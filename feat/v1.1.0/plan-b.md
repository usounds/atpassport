# v1.1.0 候補 B（Rich Directory・搭乗ゲート・`@atpassport/client` v1.1.0）実装計画

記録日: 2026-12-29  
根拠仕様: [specs.md](./specs.md)（セクション 3・6）

## 0. 前提・コードベース確認に基づく設計判断

1. **搭乗チケットは既存 `AtPassportShareTokens` テーブルに同居（インフラ追加ゼロ）**
   - [sst.config.ts](../../packages/frontend/sst.config.ts) の `AtPassportShareTokens`（`SHARE_TOKENS_TABLE_NAME`、PK: `token`、TTL: `expiresAt`）に `BOARDING#<ticket>` プレフィックスで保存する。
   - ローカル開発用スタブ（[db.ts](../../packages/frontend/src/lib/db.ts)）は現在 `DeleteCommand` の `ReturnValues: 'ALL_OLD'` を返さないため、アトミック消費の挙動再現用にスタブを最小限拡張する。
2. **`AtPassportVerifiedDomains` は任意属性追加のみ（GSI 変更不要）**
   - `PublicVerifiedIndex` / `VerifiedByDidIndex` はいずれも `projection: "all"` のため、SST 定義変更なしで任意メタデータ項目をそのまま参照できる。
3. **OAuth `permissionSet` 変更・再同意を不要にする**
   - 開発者ポータルの OAuth スコープは `include:net.atpassport.permissionSet`（[DeveloperPortal.tsx](../../packages/frontend/src/app/%5Blocale%5D/developers/verify/DeveloperPortal.tsx)、[CallbackHandler.tsx](../../packages/frontend/src/app/%5Blocale%5D/developers/verify/callback/CallbackHandler.tsx)、[oauth-client-metadata.json/route.ts](../../packages/frontend/src/app/oauth-client-metadata.json/route.ts)）を使用している。
   - 新規 XRPC NSID を追加すると既存セッションでスコープ不足になるため:
     - `oauthClientId` 同期・メタデータ保存は既存の **`net.atpassport.verify.update`** を拡張して行う。
     - `at-store` 読み取りは公開情報ルックアップ用の Next.js API Route（**`POST /api/developers/atstore-lookup`**、確認済みドメイン存在確認＋レート制限）で実装する。

---

## 1. Phase B1: バックエンド基盤・Lexicon・搭乗 API

対象: `lexicons/`、`packages/frontend/`

### 1.1 Lexicon 拡張 & 型再生成
- [lexicons/net/atpassport/verify/list.json](../../lexicons/net/atpassport/verify/list.json) および [update.json](../../lexicons/net/atpassport/verify/update.json) に、すべて **任意フィールド**（`required` は変更しない）として以下を追加:
  - `list.json` (`#domain.properties`):
    - `oauthClientId`（string, `format: "uri"`）
    - `appName`（string、`list` 出力のみ・OAuth `client_name` 由来で読み取り専用）
    - `appUrl`（string, `format: "uri"`、`list` 出力のみ・OAuth `client_uri` 由来で読み取り専用）
    - `description`（string、単一言語・プレーンテキスト最大 160 文字）
    - `category`（string、`social` / `blog` / `media` / `tools` / `other`）
    - `boardingUrl`（string, `format: "uri"`、確認済みドメイン配下の `https:` URL、既存 `callbackUrl` 兼用）
    - `boardingMode`（string、`postmessage` | `post`）
    - `metadataSyncedAt`（string, `format: "datetime"`、`list` 出力のみ）
  - `update.json` (`#input`):
    - `properties`: `oauthClientId`（string）、`description`（string）、`category`（string）、`boardingUrl`（string）、`boardingMode`（string）、`syncMetadata`（任意 boolean）
    - **`nullable`**: `["privacyPolicyUrl", "termsOfServiceUrl", "oauthClientId", "description", "category", "boardingUrl", "boardingMode"]`（明示的な `null` 解除を Lexicon 上でも正式に許可）
- `pnpm exec lex-cli`（[lex.config.js](../../lex.config.js)）が v3 形式のため、`packages/frontend/src/lexicons/types/net/atpassport/verify/{list,update}.ts` を既存記法に合わせて更新し、`lexicon-sync.test.ts` で JSON 定義（`properties` / `nullable` / `syncMetadata`）と TS スキーマの整合性を自動テストで保証する（`lex.config.js` は未変更）。

#### 任意フィールドの削除・解除・再同期契約（指摘 #5）

| 入力状態（`net.atpassport.verify.update`） | 挙動 |
| :--- | :--- |
| フィールド省略（`undefined`） | `UpdateItem` 式に含めず既存値を維持 |
| 明示的な解除（`null` または `""`） | `UpdateItem` の `REMOVE` で当該属性を削除 |
| `oauthClientId` の解除（`null` または `""`） | `oauthClientId` / `appName` / `appUrl` / `metadataSyncedAt` を削除し、`privacyPolicyUrl` / `termsOfServiceUrl` の手動入力を再許可 |
| `oauthClientId` の再同期（`syncMetadata: true` または新 URL 指定） | 同期元 JSON から削除された項目（`client_name` / `client_uri` / `policy_uri` / `tos_uri`）は `null` 扱いとなり属性を確実に消去 |
| `boardingUrl` の解除（`null` または `""`） | 搭乗ゲートを無効化（`boardingUrl` を削除し、`boardingMode` 未指定なら `boardingMode` も削除） |
| `description` / `category` の解除（`null` または `""`） | 当該属性を削除 |

### 1.2 IP ピニング JSON 取得・OAuth メタデータ検証
- `packages/frontend/src/lib/verification-fetch.ts`:
  - 既存の `fetchVerificationFile` 系 IP ピニング方式（DNS 解決・プライベート/予約 IP 遮断・解決済み IP へ直接接続・`servername`/`Host` 指定・リダイレクト禁止・64KB 上限・短タイムアウト）を汎用化し、`fetchPinnedJson` を追加。
  - 対象 URL はポート指定・認証情報・フラグメントなしの `https:` URL のみ許可。HTTP 200 かつ `application/json` レスポンスのみ受理。
- `packages/frontend/src/lib/oauth-client-metadata-fetch.ts`（新規）:
  - 確認済みドメインとの一致検証 helper（**`file` 検証は完全一致のみ、`oauth` 検証はサブドメイン可**）。
  - `oauthClientId` URL 検証 → `fetchPinnedJson` 取得 → Zod 厳格パース。
  - `metadata.client_id === oauthClientId` 自己一致検証。
  - `client_uri` / `policy_uri` / `tos_uri` の確認済みドメイン配下 `https:` 検証（`logo_uri` は無視）。
  - プレーンテキストサニタイズ（BiDi 制御文字 `U+202A`–`U+202E`・`U+2066`–`U+2069` 等や制御文字の除去＋文字数上限）。

### 1.3 `at-store` 公式 XRPC 連携
- `packages/frontend/src/lib/atstore.ts`（新規）:
  - `GET https://atstore.fyi/xrpc/fyi.atstore.directory.getListing?externalUrl=https://<verifiedDomain>`（完全一致しない場合は `fyi.atstore.directory.searchListings?q=<domain>` へフォールバックし、`externalUrl` のホスト一致で確認）。
  - `GET https://atstore.fyi/xrpc/fyi.atstore.directory.getListingAuth?uri=<uri>` で `clientMetadataUrl` 候補を取得。
  - `externalUrl` ホストが確認済みドメインと一致すること、`clientMetadataUrl` が確認済みドメイン配下の `https:` であることを検証（最終的には `oauth-client-metadata-fetch.ts` で直接 IP ピニング fetch）。
  - `tagline`（優先、無ければ `description` 先頭 160 文字）・`category` 推定・`clientMetadataUrl` 候補をサニタイズして返す。
- `packages/frontend/src/app/api/developers/atstore-lookup/route.ts`（新規）:
  - `POST` 限定、確認済みドメインの存在確認、IP / ドメイン単位のレート制限付き。

### 1.4 確認済みドメイン保存・返却の拡張
- `packages/frontend/src/lib/security.ts`: `VerifiedDomain` / `VerifiedDomainMetadata` を新フィールド対応に拡張し、初回登録用の `verifyDomainInDb` に加えて、既存ドメイン更新用の **`updateVerifiedDomainInDb`（DynamoDB `UpdateItem` の `SET` / `REMOVE` ＋ `verifiedAt` 楽観ロック）** と `DomainUpdateConflictError` を追加する（更新成功時は `verifiedAt` も更新し、次回の競合検出に使用する）。
- `packages/frontend/src/app/xrpc/net.atpassport.verify.list/route.ts`: 任意フィールドをレスポンスへ含める。
- `packages/frontend/src/app/xrpc/net.atpassport.verify.update/route.ts`:
  - `verifyDomainInDb`（`PutItem` 全置換）による同時更新上書きを避けるため、**`updateVerifiedDomainInDb`（`SET` / `REMOVE` 部分更新＋`verifiedAt` 条件付き楽観ロック）** を使用する。競合時（`DomainUpdateConflictError`）は **`409 Conflict`** `{ success: false, error: 'conflict' }` を返す。
  - `oauthClientId` 指定（または再同期）時は `oauth-client-metadata-fetch.ts` を実行し、`appName` / `appUrl` / `privacyPolicyUrl` / `termsOfServiceUrl` / `metadataSyncedAt` を OAuth メタデータで上書き保存（読み取り専用項目として扱う。同期元から消えた項目は `REMOVE`）。
  - `oauthClientId` 解除時は同期管理属性を `REMOVE` し、ポリシー URL の手動入力を再許可。
  - `boardingUrl` 解除時は搭乗ゲート無効化として `boardingUrl`（および未指定なら `boardingMode`）を `REMOVE`。
  - `description`（最大 160 文字・制御文字除去）、`category`、`boardingUrl`（確認済みドメイン配下 `https:`、`file` 検証は完全一致のみ）、`boardingMode` を検証して更新。

### 1.5 搭乗チケット発行・消費 API & サーバー向け `POST` ルート
- `packages/frontend/src/lib/db.ts`: スタブの `PutCommand` を全置換に修正、`UpdateCommand` に `SET` / `REMOVE` および `ConditionExpression`（`attribute_exists` / `verifiedByDid` / `verifiedAt`）対応を追加、`DeleteCommand` に `ConditionExpression`（`attribute_exists` / `targetOrigin = :origin`）と `ReturnValues: 'ALL_OLD'` 対応を追加。
- `packages/frontend/src/lib/boarding.ts`（新規）:
  - `createBoardingTicket({ sessionUuid, did, username, targetDomain, targetOrigin, boardingUrl, mode })`: 暗号学的ランダム文字列を生成し、`token: "BOARDING#<ticket>"`、`expiresAt = now + 60` を `AtPassportShareTokens` へ保存。
  - `redeemBoardingTicket(ticket, origin)`: `DeleteCommand`（`ReturnValues: 'ALL_OLD'`）＋ `ConditionExpression`（`attribute_exists(#t) AND targetOrigin = :origin`）でアトミックに 1 回限り削除・取得し、TTL 遅延対策としてアプリ側でも必ず `expiresAt > now` を検証。
- `packages/frontend/src/app/api/boarding/create/route.ts`（新規）:
  - `POST` 限定（`postmessage` 方式用）、同一オリジン検証、セッション Cookie 検証、`did` 所有権検証（`getAssociations`）、確認済みドメイン & `boardingUrl` 検証、IP / セッション単位レート制限。
- `packages/frontend/src/app/api/boarding/redeem/route.ts`（新規）:
  - `POST` / `OPTIONS`。`Access-Control-Allow-Origin: *` および `Access-Control-Allow-Credentials` は使用しない。
  - **ブラウザ通信（`Origin` ヘッダーあり）**: `Origin` ヘッダーを優先・必須とし、確認済みドメインかつチケットの `targetOrigin` と一致した `Origin` のみ許可。`body.origin` が同時に渡されて `Origin` ヘッダーと不一致なら `403 invalid_origin` で拒否。
  - **サーバー間通信（`Origin` ヘッダーなし）**: `body.origin` を必須とし、確認済みドメインの `https:` origin であることを検証（CORS ヘッダーは返さない）。チケットの秘匿性（URL 非露出・TLS・短命 60 秒・1 回限り消費）が本方式のセキュリティ要件となる。
  - アトミック消費して `{ username, did }` のみを 1 回限り返却。
- `packages/frontend/src/app/api/boarding/post/route.ts`（新規・指摘 #1 & #3 解消）:
  - **`GET /[locale]/boarding/post?ticket=...` は廃止**し、**同一オリジンの `POST /api/boarding/post` で専用 HTML ページを直接生成**する（チケットは URL に一切露出させない）。
  - 同一オリジン検証（`Origin === getPublicRequestOrigin(request)` 必須、`Sec-Fetch-Site` があれば `same-origin` 必須）、セッション・所有 DID・確認済みドメイン・`boardingMode === 'post'` 検証、レート制限。
  - 発行したチケットを HTML エスケープ済みの隠し `<form method="POST" action="<boardingUrl>"><input type="hidden" name="atpticket" value="<ticket>" /></form>` に格納し、per-response `nonce` 付きスクリプトで自動送信。
  - `Cache-Control: private, no-store, max-age=0, must-revalidate`、`Pragma: no-cache`、`Vary: Cookie`、`X-Robots-Tag: noindex, nofollow` を設定。
  - **単一宛先限定の個別 CSP**: `default-src 'none'; script-src 'nonce-<nonce>'; style-src 'nonce-<nonce>'; form-action <targetOrigin>; base-uri 'none'; frame-ancestors 'none'; object-src 'none'`（`https:` 全体の許可は行わない）。
- `packages/frontend/src/lib/csp.ts` & `packages/frontend/src/proxy.ts`:
  - `csp.ts` は全ルートで厳格に `form-action 'self'` を維持。
  - `proxy.ts` は `/api/boarding/post` のみ Route Handler 自身の個別 `Content-Security-Policy` を上書きしないよう除外。

### 1.6 Phase B1 テスト
- Vitest 単体テストを追加:
  - `fetchPinnedJson`（SSRF / プライベート IP / ポート指定 / リダイレクト / サイズ上限 / 非 JSON）
  - `oauth-client-metadata-fetch`（自己一致・`file` 完全一致・`oauth` サブドメイン・`logo_uri` 無視・BiDi 制御文字除去）
  - `atstore`（`getListing` 正常・`searchListings` フォールバック・`externalUrl` ホスト不一致拒否・未登録/障害）
  - `boarding` & `api/boarding/{create,redeem,post}`（アトミック 1 回消費・2 回目失敗・期限切れ拒否・`Origin` 不一致 CORS 拒否・`Origin` と `body.origin` 不一致拒否・未所有 DID 拒否・単一宛先 `form-action` CSP・`Cache-Control: no-store`・URL 非露出）
  - `xrpc/net.atpassport.verify.{list,update}` の新フィールド検証・保存・返却・属性削除（`null`/空文字クリア・`boardingUrl` 無効化・再同期元消去）・`UpdateItem` 楽観ロック競合時の `409 conflict`
  - `lexicon-sync.test.ts`（`list.json` / `update.json` の `properties` / `nullable` / `syncMetadata` と生成済み TS スキーマの整合）
  - `csp.test.ts`（全ルート `form-action 'self'` 維持）・`proxy.test.ts`（`/api/boarding/post` の個別 CSP 非上書き）

---

## 2. Phase B2: `@atpassport/client` v1.1.0

対象: `packages/atpassport-client/`

### 2.1 エラーコード追加（`src/errors.ts`）
- `AtPassportErrorCode` に以下を追加:
  - `boarding_unavailable`
  - `boarding_timeout`
  - `invalid_ticket`
  - `invalid_origin`
  - `method_not_allowed`

### 2.2 高レベル API（`src/core.ts`）
- 既存 API（`generateAuthUrl` / `parseCallback` / `requestHandleAssist` / Cookie ヘルパー）は後方互換で維持。
- コンストラクタに `cookie?: AtpstateCookieOptions` を追加し、`start` / `resolveCallback` / `createLoginRedirect` / `handleCallbackRequest` で共有。
- 戻り値型 `AtPassportResolvedResult<R>`（`source: 'callback' | 'boarding'` のタグ付きユニオン、指摘 #6 解消）をエクスポート。
  - **`source === 'callback'`**: `customParams: Record<R, string>`（`requiredParams` の存在を保証）。
  - **`source === 'boarding'`**: Directory 起点のため RP が `customParams` を指定する機会がない。`customParams: Partial<Record<R, string>>`（存在保証なし）とし、`source === 'callback'` への絞り込みまたはデフォルト値フォールバック（`?? '/'`）を TypeScript の型で強制する。
- 追加メソッド:
  - **`start(options?)`**:
    - `fedcm: true` かつ対応環境なら `requestHandleAssist()` を実行して返却。
    - ユーザーキャンセル時はリダイレクトせず `null` を返却。
    - 非対応・エラー時は `fallbackUrl` 指定時（同一オリジンの相対パス／URL のみ許可）はその URL へ遷移、未指定時は `generateAuthUrl()` → `setAtpstateCookie()` → `window.location.assign(url)` を自動実行。
    - `requiredParams` 設定時は `customParams` を型必須にする。
  - **`resolveCallback()`**（SPA / ブラウザ完結・指摘 #4 非同期競合対策）:
    - `?atpboarding=1` 検知時:
      1. `window.opener` 確認（不在時は `boarding_unavailable`）。
      2. **`message` リスナーを登録してから** ランダム `nonce` 付き `{ type: 'ready', nonce }` を `window.opener.postMessage(..., baseUrlOrigin)` で送信する。
      3. **`event.source === window.opener`、`event.origin === baseUrlOrigin`、`event.data.nonce === nonce`** の 3 点を厳格検証（10 秒タイムアウト時は `boarding_timeout`）。
      4. 成功・失敗・タイムアウトの **すべての経路で `finally` によりリスナーを解除**。
      5. `credentials: 'omit'` で `POST /api/boarding/redeem`（ブラウザ通信なので `Origin` ヘッダーが正、`body.origin` は省略または一致値）を呼んで返却。
    - 通常リダイレクト帰り: `readAtpstateCookie(document.cookie)` → 即 `clearAtpstateCookie({ httpOnly: false })` → 既存 `parseCallback()` を実行して返却。
  - **`createLoginRedirect(customParams?)`**（サーバー向け）:
    - `generateAuthUrl()` + `serializeAtpstateCookie()` による `302` `Response` を一発生成。
  - **`handleCallbackRequest(req)`**（サーバー向け、`GET` / `POST` 共通・指摘 #2 契約明記）:
    - `POST`: `Origin === baseUrlOrigin` と `Sec-Fetch-Mode` / `Sec-Fetch-Dest`（付与時）検証 → `formData` から `atpticket` 抽出 → サーバー間通信として `POST /api/boarding/redeem` に `{ ticket, origin: callbackOrigin }` を送信（チケット秘匿性・TLS 前提）→ `{ result, setCookie: null }`。
    - `GET`: `Cookie` ヘッダーから `atpstate` 抽出 → 既存 `parseCallback()` 検証 → `{ result, setCookie: clearAtpstateCookie(...) }`。
    - その他メソッド: `AtPassportError("method_not_allowed", ...)` をスロー。

### 2.3 UI コンポーネント（`src/ui.tsx`）
- `<AtPassportButton />` を追加（`passport`, `onSelect`, `onError`, `customParams`, `fallbackUrl`, `variant`, `className`, `style`, `children` 等）。
- 外部 CSS import 不要のインラインスタイル基準＋`className` / `style` / `variant` で上書き可能。
- 公式アイコン（`AtPassportIcon`）・多言語ラベル（`AtPassportUI`）・`passport.start()` を内包。
- `.` および `./core` が React 非依存のままであることを確認する。

### 2.4 Phase B2 テスト・ドキュメント
- `src/__tests__/` に `start` / `resolveCallback` / `createLoginRedirect` / `handleCallbackRequest` / `<AtPassportButton />` / React 非依存検証テストを追加。
- `README.md`、`README_ja.md`、`CHANGELOG.md` を v1.1.0 内容に更新。

---

## 3. Phase B3: Frontend UI・Rich Directory・`/example`・6 言語 i18n

対象: `packages/frontend/`

### 3.1 開発者ポータル（`DomainList.tsx` / `DeveloperPortal.tsx`）
- ドメイン設定モーダルを拡張:
  - **「at-store から自動読み込み」** ボタン（`POST /api/developers/atstore-lookup` 呼び出し → `description` / `category` / `oauthClientId` 下書き入力）。
  - **`oauthClientId`** 入力欄 ＋ 同期プレビュー（`client_name` / `client_uri` / `policy_uri` / `tos_uri` を読み取り専用表示＋「メタデータ再取得（同期）」ボタン）。
  - **`description`**（160 文字カウンタ付き）・**`category`** セレクト・**`boardingUrl`**（既存 `callbackUrl` と兼用である旨の説明付き）・**`boardingMode`**（`postmessage` / `post`）設定。

### 3.2 Rich Directory & 搭乗ゲート起動 UI（`directory/page.tsx` / `DirectoryClient.tsx`）
- 検索入力・カテゴリフィルタを追加。
- 各アプリカードに `client_name`（未設定時はドメイン）＋ **確認済み `domain` を必ず併記**＋ `description`＋カテゴリを表示。
- **既存確認済みドメインへの後方互換性**:
  - `oauthClientId` 未登録のドメインでは `appUrl` が存在しないため、通常のアプリ起動リンクは **`appUrl ?? \`https://${domain}\``** とする。
  - **`boardingUrl` 未設定のドメインでは搭乗ボタンを表示しない**（通常起動リンクのみ表示）。
- **ハンドル 0 件ユーザー**: 通常の「アプリを開く（`appUrl ?? \`https://${domain}\``）」リンクと軽い登録案内のみ表示（搭乗ボタンは出さない）。
- **複数ハンドル登録済みユーザー**: ページ上部に **「搭乗に使うハンドル」セレクタを 1 つ配置**（初期値は先頭ハンドル）。
- 搭乗ボタン押下時（`boardingUrl` 設定済みのみ表示）:
  - 搭乗 URL の生成は文字列連結（`${boardingUrl}?atpboarding=1`）を行わず、**`const launchUrl = new URL(boardingUrl); launchUrl.searchParams.set('atpboarding', '1');`** を使用して既存のクエリパラメータを保持する。
  - `boardingMode === 'postmessage'`（既定・指摘 #4 非同期競合対策）:
    1. **ポップアップ起動前に `message` リスナーを登録** し、呼び出し単位の状態オブジェクト（`rpWin`, `pendingReadyNonce`, `ticket`, `timer`）を保持する。
    2. クリックハンドラ内で **同期的に（`await` の前に）`rpWin = window.open(launchUrl.toString())`** し、`rpWin === null`（ポップアップブロック）なら即リスナー解除して通知する。
    3. 並行して `POST /api/boarding/create` でチケットを発行する。
    4. `ready`（`event.source === rpWin && event.origin === targetOrigin`）とチケット発行完了の **両方** が揃った時点で `rpWin.postMessage({ ticket, nonce }, targetOrigin)` を送信する（どちらが先に到着しても競合しない）。
    5. 成功・失敗・ウィンドウ閉鎖・タイムアウト時に必ずリスナーを解除し、連続クリック時も呼び出し単位で分離する（単体 / E2E テスト対象）。
  - `boardingMode === 'post'`: 隠し `<form method="POST" action="/api/boarding/post">`（`domain`, `did` を送信）を同一オリジン `POST` し、サーバー側が返した HTML の隠しフォーム経由で RP へ `POST` する（チケットを URL に一切露出させない）。

### 3.3 `/example` & 開発者ガイド & 6 言語翻訳
- `src/app/[locale]/example/ExampleAppClient.tsx`: `start()` / `resolveCallback()` および搭乗ゲートのライブデモ・テスターを追加。
- `src/messages/{en,ja,pt,de,fr,es}.json`: 新規キーを 6 言語すべてに追加（`i18n.test.ts` でキー完全一致を保証）。
- `src/content/developers-guide/{en,ja}.md`: v1.1.0 の `start` / `resolveCallback` / `handleCallbackRequest` / `<AtPassportButton />`・`oauthClientId`・`at-store` 連携・搭乗ゲート手順を追記。

---

## 4. Phase B4: 総合検証 & リリース順序

### 4.1 自動テスト・ビルド検証 & ブラウザ別リリース条件（指摘 #7）
- `packages/atpassport-client`:
  - `pnpm test && pnpm lint && pnpm build`
  - `resolveCallback()` の `event.source === window.opener` / リスナー登録順 / タイムアウト時解除テスト、`AtPassportResolvedResult<R>` の型テスト
- `packages/frontend`:
  - `pnpm test && pnpm lint && pnpm build`
  - Playwright E2E（**Chromium・Firefox・WebKit ＋ Mobile Safari** をリリース条件に含める）:
    - Rich Directory 検索/フィルタ・0 件/複数ハンドル表示、Developer Portal 設定/同期/解除 UI
    - **異なる origin 間** での搭乗フロー（`postMessage` および `POST`）
    - `POST` 方式の `Origin` 検証・フォーム送信・`Cache-Control: no-store`・単一宛先 `form-action` CSP・URL 非露出
    - 期限切れ・二重消費・並行起動（連続クリック）・ポップアップブロック・`window.opener === null`・タイムアウト・`ready` 先着パターン

### 4.2 リリース順序
1. `frontend` 先行デプロイ（`/api/boarding/{create,post,redeem}`・`/api/developers/atstore-lookup`・OAuth `client_id` & `at-store` 同期）
2. `@atpassport/client` v1.1.0 を npm 公開 → `/example`・開発者ガイドのバージョン整合確認
