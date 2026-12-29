# @passport v1.1.0 確定仕様メモ

記録日: 2026-12-29

## 1. この文書の位置付け・確定スコープ

本書は、v1.1.0 に向けて検討・合意した仕様メモです（オープン論点はすべてクローズ済み）。

### 確定スコープ（3 本柱）

- **候補 A**: ハンドル一括メタデータ更新（ライト版）
- **候補 B**: OAuth `client_id` & `at-store` 公式 XRPC 連携 Rich Directory ＋ 搭乗ゲート（`window.open` + `postMessage` 主軸 ＋ サーバー向け `POST` + `Origin` オプション）＋ `@atpassport/client` 1 行化
- **候補 C**: ブラウザ拡張機能の強化（`Alt+P` 標準ポップアップ即起動・キャッシュ・サイト別前回ハンドル最上位・右クリックサブメニュー・6 言語対応）

### 前提方針

- **追加の固定費ゼロで価値を届ける**
  - Safari 拡張機能の App Store 公開は、Apple Developer Program の年会費（\$99/年）が毎年継続して発生する個人運営上の負担が大きいため、**v1.1.0 のスコープ外**とする。
  - 代わりに、Web 完結で **Safari / iOS を含む全ユーザー** に効く機能と、既存の **Chrome / Firefox 拡張ユーザー** の日常操作を大幅に引き上げる機能の双方で v1.1.0 の価値を高める。
- **Web App Manifest / PWA 化（`display: "standalone"`）は不採用**
  - 現状 [layout.tsx](../../packages/frontend/src/app/%5Blocale%5D/layout.tsx) で `apple: '/icon128.png'` が設定済みであり、マニフェスト追加で得られるメリットはホーム画面追加時の `short_name` や `start_url` の指定程度にとどまる。
  - 一方、iOS Safari では `display: "standalone"` の PWA と Safari 本体で **Cookie が完全に分離** されるため、「PWA 側で登録したハンドルが、通常 Safari で連携アプリから開いたときに 0 件扱いになる」という重大な体験劣化・事故を招く。
  - もし将来アイコン・起動先の見栄えを整える目的で導入する場合でも、`display: "browser"`（通常タブ起動）に限定する。

### 候補の役割分担

| 候補 | 主な対象 | 強み | 留意点 |
| :--- | :--- | :--- | :--- |
| **A. ハンドル一括メタデータ更新（ライト版）** | Web 全ユーザー | 既存基盤の延長で小さく実装でき、ハンドル変更・PDS 移行時の一括更新と失敗通知が手軽 | フル診断（DNS/HTTP 切り分け・公開 `/check`）は v1.1.0 では見送り |
| **B. 搭乗ゲート & Rich Directory** | Web 全ユーザー（Safari / iOS 含む）＋ 開発者 | 対応アプリ増加の動機になり、Safari でも拡張なしで完結 | 登録アプリが増えて初めて本領発揮 |
| **C. 拡張機能の操作性大幅強化** | Chrome / Firefox 拡張ユーザー | 未対応アプリを含む全サイトで毎日 1 秒時短。体感インパクト大 | デスクトップ Chrome / Firefox 限定 |

---

## 2. 主軸候補 A: ハンドル一括メタデータ更新（ライト版）

atproto ではハンドル変更や PDS 引っ越しが起きると、現状は `/handles` で 1 件ずつ「3 点メニュー → メタデータを更新」を押す必要がある。v1.1.0 では `@passport` のシンプルさを保つため、**ライト版（一括更新＋変更・解決失敗の通知）** に絞って実装する。

### 対象・活用する既存資産

- `packages/frontend/src/lib/atproto-server.ts`（`resolveIdentity`）
- `packages/frontend/src/lib/actions.ts`（`refreshAssociation`）
- `packages/frontend/src/components/AssociationItem.tsx` / `AssociationListClient.tsx`

### 機能仕様

- `/handles` に **「すべて更新」** ボタンを 1 つ配置する。
- 登録済みハンドル全件に対して既存の `resolveIdentity` と `updateAssociation` を一括実行し、結果をまとめて通知する。
  - **変更あり**: ハンドル変更（例: `@old.bsky.social → @new.example.com`）や PDS 移行があればそのまま最新情報へ更新し、更新内容を通知する。
  - **変更なし**: 正常に確認できた旨を表示する。
  - **解決失敗**: 「`@broken.example` は解決できませんでした」のように分かりやすく表示する。

### パフォーマンス・セキュリティ要件・確定パラメータ

- ページ表示時の自動実行ではなく、**明示的なボタン操作** を起点に実行する。
- 相手側（`plc.directory` や PDS）への負荷を抑えるため、**並列数上限 5 件**、**同一セッションの実行クールダウン 30 秒**、および **IP / セッション単位のレート制限** を設定する。
- **結果通知 UI**: トースト＋変更/失敗サマリー表示。
- **エラー詳細の漏洩防止**: ユーザーへ返す失敗理由は `dns_failed` / `timeout` / `unreachable` / `invalid_response` 等の **固定コードに丸め**、生のネットワークエラーや解決先 IP は返さない。
- `com.atproto.sync.getRepoStatus` 疎通チェック、DNS/HTTP 経路切り分け診断、未ログインで使える公開 `/check` ページといった **フル診断機能は v1.1.0 では見送り**、セクション 5（バックログ）へ分離する。

---

## 3. 主軸候補 B: `@passport` 起点の「搭乗ゲート（App Launcher & Rich Directory）」

現状の `/directory`（ドメイン名と確認者の Bluesky プロフィールのみ表示）を拡張し、**確認済みアプリを探して、そのまま自分のハンドルでログイン開始できるランチャー** へ引き上げる。Web 完結のため Safari / iOS でも拡張なしで恩恵がある。

### 対象ファイル

- `lexicons/net/atpassport/verify/list.json`
- `lexicons/net/atpassport/verify/update.json`
- `packages/frontend/src/lib/security.ts`（`VerifiedDomain`、`VerifiedDomainMetadata`）
- `packages/frontend/src/lib/verification-fetch.ts`（IP ピニング方式の SSRF 対策済み取得基盤）
- `packages/frontend/src/lib/csp.ts`（サーバー向け `POST` オプションを有効化する搭乗送信ルートのみ `form-action` を確認済み RP へ限定許可）
- `packages/frontend/src/app/xrpc/net.atpassport.verify.update/route.ts`（`normalizeVerifiedDomainPolicyUrl`）
- `packages/frontend/src/app/[locale]/developers/verify/DomainList.tsx`
- `packages/frontend/src/app/[locale]/directory/page.tsx` / `DirectoryClient.tsx`
- `packages/frontend/src/app/[locale]/authentication/page.tsx`
- `packages/atpassport-client/src/core.ts`（`start` / `resolveCallback` / `createLoginRedirect` / `handleCallbackRequest`）
- `packages/atpassport-client/src/ui.tsx`（`<AtPassportButton />`）

### OAuth `client_id` メタデータ自動取得ベースの構成（すべて任意）

atproto OAuth 対応アプリは `client_id`（クライアントメタデータ JSON の URL）を公開しているため、開発者ポータルでは `oauthClientId` の登録を起点にメタデータを自動取得して二重管理をなくす。`oauthClientId` が未設定の確認済みドメインは従来どおり手動運用でき、後方互換性を維持する。

| 取得元 | フィールド | `@passport` での用途 |
| :--- | :--- | :--- |
| **`oauthClientId` の JSON から自動取得（読み取り専用・スナップショット保存）** | `client_name` | アプリ表示名（`appName`） |
| | `client_uri` | アプリのトップ URL（`appUrl`） |
| | `policy_uri` | FedCM の `privacyPolicyUrl` へ自動反映 |
| | `tos_uri` | FedCM の `termsOfServiceUrl` へ自動反映 |
| | `logo_uri` | **無視（採用しない）**。Bluesky 本家でも未使用であり、既存の厳格な CSP（`img-src 'self' blob: data: https://cdn.bsky.app`）およびプライバシー境界を維持するため |
| **開発者ポータルで任意補完（`at-store` から自動入力も可）** | `description` | Directory 用の短い紹介文（**単一言語・プレーンテキスト最大 160 文字**。未入力でも `client_name` と `domain` で綺麗に成立） |
| | `category` | Directory 用のカテゴリ（例: `social` / `blog` / `media` / `tools` / `other`） |
| | `boardingUrl` | 搭乗ゲートの受け口 URL（確認済みドメイン配下の `https:` のみ。**既存の `callbackUrl` 1 本と兼用**） |

同期項目（`client_name` / `client_uri` / `policy_uri` / `tos_uri`）は **OAuth メタデータを正（読み取り専用）** とし、手動上書きはさせず「メタデータ再取得（同期）」で更新する。`description` のモデレーションは「確認済みドメイン限定＋既存の運営却下/BAN 機構＋プレーンテキスト・160 文字上限・制御文字除去」とする。

#### `at-store`（`atstore.fyi`）公式 XRPC 連携（任意自動読み込み）

スクレイピングは行わず、`atstore.fyi` が公開している公式 XRPC API を開発者ポータルの **「at-store から自動読み込み」ボタン** から呼び出して下書きを補完する。開発者本人の PDS に `fyi.atstore.listing.detail` レコードが無くても利用できる。

1. `GET https://atstore.fyi/xrpc/fyi.atstore.directory.getListing?externalUrl=https://<verifiedDomain>`
   - URL の末尾スラッシュ差やサブパス等で完全一致しない場合は、`GET https://atstore.fyi/xrpc/fyi.atstore.directory.searchListings?q=<domain>` で検索し、`externalUrl` のホスト一致で確認する。
   - `tagline`（優先、無ければ `description` 先頭 160 文字）・`category`・タグおよび正規 `uri` を下書き入力する。
2. `GET https://atstore.fyi/xrpc/fyi.atstore.directory.getListingAuth?uri=<uri>`
   - 返却された `clientMetadataUrl` を `oauthClientId` 欄へ自動補完する。
3. **セキュリティ・疎結合要件**:
   - `at-store` から返ってきた `externalUrl` のホスト名が **確認済みドメインと一致すること** を必ず検証する。
   - `getListingAuth` が返した `clientMetadataUrl` はそのまま信用せず、**確認済みドメイン配下の `https:` であることを検証したうえで `@passport` から直接 IP ピニング fetch し、`metadata.client_id` 自己一致検証** を通す。
   - `tagline` / `description` は BiDi 制御文字除去・160 文字上限・プレーンテキスト描画を徹底する。
   - `/directory` 表示時に `atstore.fyi` へアクセスせず、登録・再同期時に DynamoDB へスナップショット保存する（未登録・障害時は手入力／空欄で正常動作）。

#### 取得・検証・保存方針

- **SSRF / DNS Rebinding 防止**: `safeFetch`（二重 DNS 解決の余地あり）ではなく、既存の `fetchVerificationFile` 系（[verification-fetch.ts](../../packages/frontend/src/lib/verification-fetch.ts)）を汎用化した **IP ピニング方式**（解決済み IP へ直接接続・`servername`/`Host` 指定・リダイレクト禁止・64KB 上限）で JSON を取得する。
- **厳格なレスポンス・URL 検証**:
  - ポート指定・認証情報・フラグメントなしの `https:` URL であること。
  - HTTP 200 かつ `application/json` のみを許可し、Zod で厳格にパースする。
  - `oauthClientId` URL が確認済みドメイン配下であること。なお、**`file` 検証ドメインのサブドメイン境界**は現在 `authentication` 側が完全一致のみ、`verify.update` 側がサブドメイン可とずれているため、共有ホスティングでのサブドメイン越境を防ぐ目的で `file` 検証は完全一致のみに統一する（`oauth` 検証はサブドメイン可）。
  - 取得した JSON 内の `metadata.client_id` が入力された `oauthClientId` URL と一致すること（自己一致検証）。
  - `client_uri` / `policy_uri` / `tos_uri` および手動補完の `boardingUrl` が、確認済みドメイン配下の `https:` URL（認証情報なし・長さ制限あり）であること。
- **なりすまし（フィッシング）対策**: `/directory` や出発画面では、**確認済み `domain` を必ず `client_name` とセットで目立つ位置に表示**し、`client_name` / `description` に対して制御文字（BiDi 文字 `U+202E` 等）の除去・文字数上限・プレーンテキスト描画を徹底する。
- **取得タイミング**: `/directory` 表示ごとの外部 fetch は行わず、ポータルでの **登録時** および **「メタデータ再取得（同期）」押下時** に DynamoDB へスナップショット保存する。

### 搭乗ゲートの方式: ブラウザ強制の `Origin` / `event.origin` 検証 ＋ Opaque ワンタイムチケット（URL 非露出）

「`@passport` がワンタイムチケットを発行して URL クエリで渡す」方式では、**攻撃者が自分の PC で発行した本物の未使用チケットを被害者に踏ませる攻撃（偽 PDS 誘導・Login CSRF）** を防げない。URL にチケットを載せず、ブラウザの Same-Origin Policy が強制する `Origin` / `event.origin` 検証と組み合わせることで、**サードパーティ Cookie 不使用・FedCM 不要・確認画面なしの完全 1 クリック直行** を全ブラウザ（Safari / iOS / Firefox / Chrome）で実現する。

#### 主軸（標準・SPA / SSR 両対応）: `window.open` ＋ `postMessage`（`event.origin` 厳格検証）

atproto の個人開発アプリは静的 SPA（`@atcute/oauth-browser-client` 等）が多く、SSR アプリでもクライアント側で共通コードを動かせるため、`window.open` ＋ `postMessage` を主軸とする。

```text
1. ユーザーが @passport で「App A × @alice」をクリック
2. ポップアップブロック回避のため、クリックハンドラ内で同期的に（await の前に）
   rpWin = window.open("https://app-a.example/callback?atpboarding=1") を開く
   ※ URL には合図のフラグだけ載せ、チケット自体は載せない（既存 /callback を兼用可能）
3. 並行して @passport サーバーが 1 回限りのランダムな ticket（TTL 60秒・宛先 origin = https://app-a.example）を
   DynamoDB に保存
4. 開かれた App A（@atpassport/client）が window.opener.postMessage({ type: "ready", nonce }, "https://atpassport.net")
5. @passport が event.source === rpWin && event.origin === "https://app-a.example" を検証し、
   rpWin 宛だけに { ticket, nonce } を postMessage
6. App A が event.origin === "https://atpassport.net" と nonce を厳格検証し、
   credentials: "omit" で POST https://atpassport.net/api/boarding/redeem へ引き換え
   → DynamoDB から条件付き削除（アトミック消費）して { username, did } を 1 回だけ返却
7. App A がそのまま atproto OAuth を開始（確認画面なし・完全 1 クリック直行）
```

- **主な利点**:
  - **SPA（サーバーなし）でも SSR でも 1 方式・同じコード** で動き、既存の `/callback` ページをそのまま兼用できる。
  - **`@passport` 側の CSP（`form-action 'self'`）を緩めずに済む**。
  - **`redeem` API は Cookie 不使用（`credentials: 'omit'`）** のため、Safari（ITP）・Firefox（Total Cookie Protection）・Chrome シークレットのサードパーティ Cookie 規制に一切引っかからない。
  - 攻撃者が `?atpboarding=1` を付けて踏ませても、`event.origin === "https://atpassport.net"` の `postMessage` とワンタイム引き換えしか受け付けないため、`atpstate` 検証のバイパスには使えない。
- **注意点（COOP）**: `@passport` 側には `Cross-Origin-Opener-Policy: same-origin` は未設定のためそのまま動作する。RP 側が `/callback` に COOP `same-origin` を付けている場合のみ、`/callback` から外すか下記のサーバー向け `POST` オプションを利用する。

#### 並設オプション（サーバーあり RP 向け）: `<form method="POST">` ＋ `Origin` 厳格検証

COOP `same-origin` を外せない SSR アプリ等向けに、同じ Opaque ワンタイムチケットを HTTP `POST` で渡す方式を並設オプションとする。既存の `/api/atpassport/callback` に `POST` を足すだけで兼用可能（`GET` ＝ 従来の `atpstate` コールバック、`POST` ＝ `Origin` 検証付き搭乗）。

```text
1. ユーザーが @passport で「Skyblur × @alice」をクリック
2. @passport が 1回限りのランダムな ticket（TTL 60秒・宛先 origin = https://skyblur.uk）を
   DynamoDB に保存
3. @passport の専用ページが隠しの <form method="POST" action="https://skyblur.uk/api/atpassport/callback">
   に atpticket を入れて自動送信（URL には一切載らない）
   → ブラウザが偽装不能なヘッダー（Origin: https://atpassport.net 等）を自動付与
4. RP サーバーが POST 限定・Origin === "https://atpassport.net"・Sec-Fetch-Mode / Sec-Fetch-Dest を検証し、
   POST https://atpassport.net/api/boarding/redeem { ticket, origin } で引き換え
   → DynamoDB から条件付き削除（アトミック消費）して { username, did } を 1 回だけ返却
5. RP サーバーが確認画面なしで 303 See Other により atproto OAuth へ直行
```

- **なぜ横渡し攻撃が成立しないか**: `GET` リンク踏ませは 405 拒否、罠サイト（`https://evil.com`）からの自動 `POST` は `Origin: https://evil.com` で即拒否、`sandbox` / `data:` URL は `Origin: null` で即拒否。iframe 埋め込みも `frame-ancestors 'none'` で遮断済み。
- **注意点（CSP）**: 現状の [csp.ts](../../packages/frontend/src/lib/csp.ts) は `form-action 'self'` のため、この方式を有効化する搭乗送信用の専用ページ／ルートのみ確認済み RP の origin へ `POST` できるよう限定許可する。

### `@atpassport/client` v1.1.0 による RP 実装の簡素化

既存の `generateAuthUrl` / `parseCallback` / `requestHandleAssist` / Cookie ヘルパーは後方互換のためそのまま残しつつ、高レベル API（[core.ts](../../packages/atpassport-client/src/core.ts)）と UI コンポーネント（[ui.tsx](../../packages/atpassport-client/src/ui.tsx)）を追加して、**FedCM・通常リダイレクト・搭乗ゲートのすべてを数行で導入可能** にする。`new AtPassport({ callbackUrl, fedcm, cookie })` のように `cookie` オプションもコンストラクタにまとめ、`start` / `resolveCallback` 間で共有する。

#### 1. SPA（ブラウザ完結） — 計 4 行で全対応

```typescript
const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  fedcm: true,
});

// ① ログインボタン側（FedCM → 非対応/エラー時は自動で atpstate 保存＆リダイレクト）
// ※ ユーザーが FedCM ダイアログを閉じた場合はリダイレクトせず null を返す
// ※ requiredParams 使用時は passport.start({ customParams: { returnTo: '/home' } }) が型必須
const result = await passport.start();
if (result) await oauthClient.signIn(result.username);

// ② /callback ページ側（搭乗ゲート ?atpboarding=1 と通常リダイレクト帰りを自動判別）
const result = await passport.resolveCallback();
await oauthClient.signIn(result.username);
```

- `resolveCallback()` の内部処理:
  - **搭乗ゲート経由（`?atpboarding=1`）**: `window.opener` との `postMessage`（`event.origin` + `nonce` 厳格検証）→ `credentials: 'omit'` で `POST /api/boarding/redeem` 引き換え。
  - **通常リダイレクト帰り**: `document.cookie` から `atpstate` を自動読み取り → 即 Cookie 削除（使い捨て）→ 既存の `parseCallback()` で厳格検証。

#### 2. サーバーあり RP（Next.js / Hono / Cloudflare Workers）

```typescript
// ① ブラウザのログインボタン側（fallbackUrl は安全のため同一オリジンのみ許可）
const result = await passport.start({ fallbackUrl: '/api/atpassport/login' });
if (result) await startOAuth(result.username);

// ② GET /api/atpassport/login（302 + __Host-atpstate HttpOnly Cookie を一発生成）
export const GET = () => passport.createLoginRedirect();

// ③ GET / POST /api/atpassport/callback（GET＝通常帰り / POST＝搭乗ゲート）
async function handle(req: Request) {
  const { result, setCookie } = await passport.handleCallbackRequest(req);
  const authUrl = await oauthClient.authorize(result.username);
  return new Response(null, {
    status: 303,
    headers: {
      Location: authUrl.toString(),
      ...(setCookie ? { 'Set-Cookie': setCookie } : {}),
    },
  });
}
export const GET = handle;
export const POST = handle;
```

- `handleCallbackRequest(req)` の内部処理:
  - **`POST`**: `Origin === 'https://atpassport.net'`・`Sec-Fetch-*` 検証 → `formData` から `atpticket` 抽出 → `POST /api/boarding/redeem` で 1 回限り消費（`setCookie: null`）。
  - **`GET`**: `Cookie` ヘッダーから `atpstate` 抽出 → `parseCallback()` で厳格検証 → 削除用 `Set-Cookie` 文字列を返す。
  - **その他メソッド**: `AtPassportError` をスロー。

#### 3. React 向けドロップインコンポーネント（`@atpassport/client/ui`）

公式アイコン・多言語ラベル（`AtPassportUI`）・`passport.start()` を内包した `<AtPassportButton />` を提供する。

```tsx
<AtPassportButton
  passport={passport}
  onSelect={(result) => oauthClient.signIn(result.username)}
/>
```

#### 4. 戻り値型（タグ付きユニオンで分岐ゼロ・型安全）

```typescript
type AtPassportResolvedResult<R extends string = never> =
  | ({ source: 'callback' } & AtPassportCallbackResult<R>)
  | {
      source: 'boarding';
      username: string;
      handle: string;
      did: string;
      pdsUrl: null;
      atpstate: null;
      customParams: Partial<Record<R, string>>;
    };
```

- `result.username` / `result.handle` / `result.did` はどちらの経路でも分岐なしでそのまま利用可能。
- `requiredParams`（例: `returnTo`）を使う RP では、`result.customParams.returnTo` が `string | undefined` となり、搭乗ゲート経由時のデフォルト値（`?? '/'`）の書き忘れをコンパイル時に検出できる。
- キャンセル（`access_denied`）や検証失敗は、これまで通りすべて `AtPassportError`（`err.code`）で統一する。

#### 5. 実運用・インフラ・Public API 設計ポイント

- **CORS 設計（`/api/boarding/redeem`）**: SPA からのクロスオリジン `fetch`（プリフライト `OPTIONS` 発生）に対して `Access-Control-Allow-Origin: *` は返さず、**確認済みドメインかつチケットの `targetOrigin` と一致した `Origin` のみ** 許可する。
- **タイムアウト・異常系・多重起動**:
  - `/callback?atpboarding=1` を直接ブックマーク等で開いた（`window.opener === null`）、ポップアップがブロックされた、RP のコールドスタートが遅い場合に備えて **タイムアウト（例: 10 秒）** と専用エラーコードを用意し、RP が `/login` 等へ安全にフォールバックできるようにする。
  - ボタン連打や複数タブ同時実行で `postMessage` が混線しないよう、`rpWin` 参照と `nonce` を呼び出し単位で管理する。
- **開発者のローカルテスト手段**: 確認済みドメイン前提の搭乗ゲートを RP 開発者が手元で検証できるよう、`/example` にライブデモ兼テスターを設置する（または `preview.atpassport.net` / ローカルテスト手順を整備する）。
- **`/directory` の UI 設計（確定）**:
  - **ハンドル 0 件ユーザー**: 通常の「アプリを開く（`client_uri`）」のみ表示し、搭乗ボタンは出さない（軽い登録案内のみ）。
  - **複数ハンドル登録済みユーザー**: 各カードごとにドロップダウンを並べず、ページ上部に **「搭乗に使うハンドル」セレクタを 1 つ配置（初期値は先頭ハンドル）** する。
- **DynamoDB / Lexicon 設計（確定）**:
  - 搭乗チケット（`atpticket`）は既存テーブルに **`BOARDING#<ticket>` プレフィックス＋ TTL** で同居させる（インフラ追加ゼロ）。
  - **TTL 遅延対策**: DynamoDB TTL は即時削除されないため、`/api/boarding/redeem` では条件付き削除だけでなく **アプリ側でも必ず `expiresAt > now` をチェック** する。
  - `lexicons/net/atpassport/verify/{list,update}.json` の追加フィールドはすべて任意（`required` に足さない）とし、後方互換を維持する。
- **`@atpassport/client` Public API 方針（確定）**:
  - `error.code` は Public API（`CHANGELOG.md`）のため、新規 `AtPassportErrorCode` は **`boarding_unavailable` / `boarding_timeout` / `invalid_ticket` / `invalid_origin` / `method_not_allowed`** とする。
  - `<AtPassportButton />` は利用側で外部 CSS import を要求しない **インラインスタイル基準 ＋ `className` / `style` / `variant` で上書き可能** な設計とする。
  - `.` および `./core` は **React 非依存** を厳守し、`<AtPassportButton />` は `@atpassport/client/ui` 専用に留める。

#### 不採用とした代替案と判断経緯

| 代替案 | 不採用の理由 |
| :--- | :--- |
| **直接 `RP/callback` へ遷移** | RP 側で `atpstate` が発行されないため、CSRF チェックで必ず弾かれる（緩和すると Login CSRF） |
| **URL クエリでワンタイム JWT / コードを渡す** | 攻撃者が自分の PC で発行した本物の未使用トークンを被害者に踏ませる偽 PDS 誘導・Login CSRF を防げない |
| **署名付き JWT チケット** | 秘密鍵 / JWKS 運用が増え、RP 側で `jti` 消費記録（DB）が必要になり、ID Token 誤認リスクもある（Opaque コード＋DynamoDB 条件付き削除の方が軽量・厳密） |
| **RP の `fetch` ＋ `@passport` Cookie 検証** | Safari（ITP）・Firefox（Total Cookie Protection）・Chrome シークレットのサードパーティ Cookie 規制で動かない |
| **FedCM API による自動取得** | Safari / Firefox が未対応で、Chrome でも初回シート表示やクールダウン制約があり二重選択になりやすい |
| **2 往復プリセレクト方式（一時 Cookie）** | RP が `GET loginUrl` で自動リダイレクトすると強制起動（Login Initiation CSRF）の温床になり、通常ログイン画面経由にすると `@passport` → RP の二度手間クリックになる |

---

## 4. 主軸候補 C: ブラウザ拡張機能の操作性大幅強化

`packages/atpassport-extension` において、ツールバーアイコンへマウス移動→読み込み待ち→クリックという手順を、**キーボード操作・右クリックによる「1 秒で終わる入力体験」** へ引き上げる。

### 権限ポリシー（セキュリティ維持）

- 現状の [wxt.config.ts](../../packages/atpassport-extension/wxt.config.ts) は、Chrome 版で `<all_urls>` を要求せず `activeTab` + `scripting` + `clipboardWrite` のみを採用している。
- 追加する権限は **`storage`** と（右クリックメニューを入れる場合）**`contextMenus`** のみに留め、**Chrome 版に `<all_urls>` は追加しない**（過剰権限警告を避ける）。

### 機能案

1. **キーボードショートカット起動 & 即時表示（最速 2 キー完結）**
   - `commands`（例: `Alt+P` / Mac は `Option+P`、ユーザーが変更可能）で即座に起動する。
   - **起動 UI は案 A（標準ポップアップ `_execute_action` 強化）に一本化**（迷わない UI・セキュリティ優先）。
     - ツールバーアイコンからも `Alt+P` からも同じ標準ポップアップが開き、キーボード操作・絞り込み検索・キャッシュ表示に対応する。ブラウザが拡張専用ウィンドウで隔離するためホストページ JS から 100% 守られ、保守コストも低い。
     - ※ 案 B（ページ内 Shadow DOM コマンドパレット）は、UI が二重化するうえページ側 `window` リスナーによるキー入力盗聴リスクがあるため **不採用**。
   - `@wxt-dev/storage`（既に `packages/atpassport-extension/package.json` の `devDependencies` に存在）による **アカウントキャッシュ（SWR）** で、起動直後は 0ms で一覧表示しつつバックグラウンドで最新情報を取得・更新する。
   - **ログアウト時のキャッシュ消去**: `/api/user/handles` が `401`（未ログイン）を返したら、`storage.local` のアカウントキャッシュを即削除する。
   - **サイト（origin）ごとの前回利用ハンドル** を拡張の `storage.local` に記録して最上位に表示し、2 回目以降は `Alt+P` → `Enter` の 2 キーで入力完了できるようにする。
2. **右クリックメニュー（`contextMenus`）からの直接入力 & 入力欄検出の改善**
   - **サブメニュー展開方式を採用**（ページ上に別 UI のミニピッカーを出さず、右クリック → ハンドル名クリックの 1 パスで完結）。
   - MV3 の Service Worker 休止に備え、アカウントキャッシュ更新時にサブメニューを同期構築する。
   - 現状の [HandleManager.ts](../../packages/atpassport-extension/src/lib/HandleManager.ts) は `input[type="text"]` を `activeElement` より先に検索しているため、ページ上部の検索欄に誤入力する恐れがある。**`activeElement`（フォーカス中の入力欄）の最優先化** および **Shadow DOM 内の `<input>` 検出** を併せて改善し、あわせて **`input[type="password"]` には入力しない誤入力ガード** を設ける。
3. **ポップアップ周りの実用強化（v1.1.0 スコープに含む）**
   - **「自動入力」と「コピー専用」の操作分離**: 行クリックは自動入力、右端のコピーボタン（または `Ctrl/Cmd+C`）は入力欄が存在するページでも確実にクリップボードへコピーする。
   - **6 言語対応（i18n パリティ）**: `packages/frontend` と同様に、拡張の `_locales` へ `pt` / `de` / `fr` / `es` を追加する（現状は `en` / `ja` のみ）。
   - ※ 開いている `bsky.app/profile/...` 等からのハンドル追加導線はバックログへ分離。

---

## 5. バックログ・v1.1.0 スコープ外

以下は v1.1.0 には含めず、後続バージョン以降へ回す項目。

- **RP Callback 側の追加セキュリティ強化**: 許可 Callback URL（`allowedCallbackUrls`）ホワイトリストの登録、およびエクスプレスパス発動条件（[AuthAccountList.tsx](../../packages/frontend/src/components/AuthAccountList.tsx)）への `atpstate` 必須化（※ `oauthClientId` / `boardingUrl` での `file` 検証完全一致ルールのみ v1.1.0 仕様に含める）。
- **ドメイン所有権確認への DNS TXT レコード対応**: [packages/atpassport-client/README.md](../../packages/atpassport-client/README.md) には DNS TXT 確認の記載があるが、実装（[net.atpassport.verify.submit/route.ts](../../packages/frontend/src/app/xrpc/net.atpassport.verify.submit/route.ts)）は現状 `oauth` / `file` のみ。ドキュメントと実装のギャップ解消を兼ねて `_atpassport.<domain>` の TXT 確認を追加する案。
- **パスポート検査（フル版）**: DID 文書とハンドルの双方向検証（DNS `_atproto.<handle>` / HTTP `/.well-known/atproto-did` 経路切り分け）、PDS の `com.atproto.sync.getRepoStatus`（`active` / `deactivated` / `suspended` / `takendown`）疎通・状態確認、未ログインでも使える公開診断ページ `/check`。
- **パスキー（WebAuthn）によるオプトイン復元・クラウド同期**: Cookie 消失・端末変更時に Face ID / Touch ID で登録済みハンドル・設定を即復元（従来のアカウント不要・Cookie のみの利用は維持。iCloud キーチェーン等と組み合わせて Safari 拡張なしでも複数端末体験を改善）。
- **アプリ別エクスプレスパス ＋ 渡航スタンプ**: 現在の [SessionSettings](../../packages/frontend/src/lib/models.ts) は全アプリ共通で `expressTargetDid` が 1 つのみ。ブラウザ側（`localStorage` / `IndexedDB`・サーバー非送信）でドメイン別の前回ハンドル・自動選択ルール・確認済みアプリへの訪問スタンプを管理する案。
- **`/handles` の使い勝手小改善**: 各行（[AssociationItem.tsx](../../packages/frontend/src/components/AssociationItem.tsx)）への 1 タップコピーボタン、ハンドルへの短いメモ / ラベル付与、ドラッグ＆ドロップ並び替え、デバイス間共有の「マージ（統合）」モードとセッション切り離し。
- **拡張機能の追加導線**: 開いている `bsky.app/profile/...` 等から `@passport` へワンクリックでハンドル追加画面へ遷移する導線。
- **`@atpassport/client` の Web Component 化**: フレームワーク非依存のドロップインボタン（`<at-passport-button>` 等）。React 版 `<AtPassportButton />` および高レベル API はセクション 3 へ昇格。
- **品質・標準仕様の切り分け**:
  - **FedCM 実ブラウザ統合 E2E テスト**: [feat/in-page-input-assist/plan.md](../in-page-input-assist/plan.md) で未完了の CDP `FedCm` による HTTPS・別 Origin 統合テスト。
  - **IdP Registration / HVP 対応**: [SPEC_UPDATE_2026-10-27.md](../idp-registration/SPEC_UPDATE_2026-10-27.md) のとおり W3C ドラフト変動途中のため、v1.1.0 リリース条件には含めず実験トラックとして分離する。

---

## 6. 確定事項サマリー & リリース順序

### 意思決定サマリー（オープン論点クローズ済み）

| 論点 | 確定方針 |
| :--- | :--- |
| **v1.1.0 スコープ** | 候補 A（ライト版）＋ 候補 B（Rich Directory・搭乗ゲート・SDK 1 行化）＋ 候補 C（拡張機能強化）の 3 本柱 |
| **候補 A パラメータ** | 並列数上限 5 件・同一セッションクールダウン 30 秒・トースト＋変更/失敗サマリー表示 |
| **OAuth `client_id` 同期項目** | OAuth メタデータを正（読み取り専用）とし、`logo_uri` は無視 |
| **`at-store` 連携** | 公式 XRPC（`getListing` / `searchListings` / `getListingAuth`）による任意自動読み込み＋検証後に直接 `oauthClientId` を IP ピニング取得・DynamoDB スナップショット保存 |
| **`description`** | 単一言語・プレーンテキスト 160 文字（未入力でも成立） |
| **搭乗ゲート方式** | `window.open` + `postMessage`（主軸）とサーバー向け `POST` + `Origin`（並設オプション）の両方を提供、URL は既存 `callbackUrl` 1 本と兼用 |
| **`/directory` ハンドル選択 UI** | 0 件時は通常リンクのみ、複数ハンドル時はページ上部にセレクタを 1 つ配置（初期値は先頭ハンドル） |
| **DynamoDB チケット保存** | 既存テーブルに `BOARDING#<ticket>` プレフィックス＋TTL（＋アプリ側 `expiresAt > now` 明示チェック）で同居 |
| **`@atpassport/client` API** | 新規エラーコード `boarding_unavailable` / `boarding_timeout` / `invalid_ticket` / `invalid_origin` / `method_not_allowed`、`<AtPassportButton />` はインライン基準（CSS 不要）＋ `className` / `style` / `variant` 上書き可、`.` / `./core` は React 非依存 |
| **拡張機能 UI・右クリック** | 案 A（標準ポップアップ `_execute_action` 強化）に一本化、右クリックはサブメニュー展開方式、6 言語対応を同梱 |
| **スコープ外（バックログ）** | `allowedCallbackUrls`・エクスプレスパス `atpstate` 必須化・DNS TXT 確認・パスポート検査フル版・Safari 拡張公開・PWA 化 |

### 運用・リリース順序

- `packages/frontend` の **6 言語翻訳（`en` / `ja` / `pt` / `de` / `fr` / `es`）**: `i18n.test.ts` のキー完全一致テストを満たすため、新画面・新通知の文言を 6 言語で揃える。
- **リリース順序**:
  1. `frontend` 先行デプロイ（`/api/boarding/redeem`・OAuth `client_id` & `at-store` XRPC 取得・ハンドル一括更新）
  2. `@atpassport/client` v1.1.0 を npm 公開 → `/example`・開発者ガイド更新
  3. `atpassport-extension` v1.1.0 を Chrome / Firefox ストアへ提出（審査待ちがあるため独立進行）
