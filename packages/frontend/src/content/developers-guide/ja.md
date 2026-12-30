---
title: "atpassportをatprotoアプリに実装する"
last_updated: "2026-12-30"
---

atpassportは、atprotoアプリ向けに「atpassport連携」と「ブラウザ拡張機能による入力アシスト」の2つのハンドル入力方法を提供します。

## 1. atpassport連携

atpassport連携は下記のメカニズムで動作します。

1. 各アプリは、「atpassportでログイン」ボタンをタップすると、callbackパラメータを指定しatpassportに遷移する
2. atpassportは、該当セッションに該当するハンドルを一覧表示し、ユーザーがハンドルをタップするとタップしたハンドルを1で指定したcallbackに付与してリダイレクトする
3. 各アプリは戻ったハンドルを利用してOAuth認証フローを開始する

連携開始の場所によってscopeが異なる場合などもカスタムパラメータでscopeを定義することで、実現することが可能です。

手順の2においてリダイレクションを直接を行う場合は、よりシームレスなログイン体験を提供することが出来るでしょう。

## 1-1. ライブラリを使う場合

TypeScriptで書かれた公式のクライアントライブラリを提供しています。ブラウザ・Node.js・エッジランタイムで動作し、CSRF対策のstate、キャンセル時のコールバック、返された値の検証を引き受けます。

```bash
npm install @atpassport/client
```

1. **atpassport へ遷移する（「atpassportでログイン」ボタン側）**

   `generateAuthUrl()` で `atpassport` の認証ページ URL と使い捨ての `atpstate` を生成し、cookie に保存してから遷移します。

   ```typescript
   import { AtPassport, setAtpstateCookie } from '@atpassport/client';

   const passport = new AtPassport({
     callbackUrl: `${window.location.origin}/callback`,
   });

   const { url, atpstate } = passport.generateAuthUrl();
   setAtpstateCookie(atpstate);
   window.location.assign(url);
   ```

2. **コールバックを受け取る（`/callback` ページ側）**

   戻ってきたユーザーを `/callback` ページで検証し、返された `username` をヒントとして atproto OAuth フローを開始します。

   ```typescript
   import {
     AtPassport,
     AtPassportError,
     readAtpstateCookie,
     clearAtpstateCookie,
   } from '@atpassport/client';

   const passport = new AtPassport({
     callbackUrl: `${window.location.origin}/callback`,
   });

   const expectedState = readAtpstateCookie(document.cookie);
   document.cookie = clearAtpstateCookie({ httpOnly: false }); // state は使い捨て

   try {
     const { username } = passport.parseCallback(window.location.href, expectedState);
     await startAtprotoOAuth(username); // username はヒント。OAuth の結果だけを信頼する
   } catch (err) {
     if (err instanceof AtPassportError && err.code === 'access_denied') {
       // atpassport で「キャンセル」が押された
     }
   }
   ```

コールバックは**認証ではありません**。`did` や `username` からセッションを作らず、`pdsurl` にサーバーからアクセスしないでください。サーバー側（`HttpOnly` の cookie）の例、エラーコード、0.2.x からの移行ガイドは [README](https://github.com/usounds/atpassport/blob/main/packages/atpassport-client/README_ja.md) にあります。[@atpassport/client (npm)](https://www.npmjs.com/package/@atpassport/client) も参照してください。

### FedCMによるハンドル入力支援（通常リダイレクトとの統合）

ChromeおよびChromium 141以降では、`AtPassport` に `fedcm: true` を指定して `passport.requestHandleAssist()` を呼び出すことで、ブラウザ標準のアカウント選択UIを表示できます。`fallback` に通常のリダイレクト連携を渡しておくと、Safari や Firefox などの非対応ブラウザ、あるいは FedCM が利用できない環境では自動で通常版（`generateAuthUrl()` → `/callback`）へフォールバックします。

```typescript
import { AtPassport, setAtpstateCookie } from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  fedcm: true,
});

const result = await passport.requestHandleAssist({
  targetInput: document.querySelector<HTMLInputElement>('[name="handle"]') ?? undefined,
  fallback: () => {
    // 非対応ブラウザや FedCM エラー時: 通常のリダイレクト連携へフォールバック
    const { url, atpstate } = passport.generateAuthUrl();
    setAtpstateCookie(atpstate);
    window.location.assign(url);
    return null;
  },
});

if (result) {
  await startAtprotoOAuth(result.username);
}
```

利用者がブラウザのアカウント選択ダイアログを閉じた場合は `fallback` は呼ばれず、`null` が返ります。また、リダイレクトへフォールバックした場合は、前述の「2. コールバックを受け取る（`/callback` ページ側）」と同じ処理でハンドルを受け取ります。

返されたハンドルは入力候補であり、本人確認の証明として扱ってはいけません。返される`username`、`did`、`token`はハンドル選択を補助する情報であり、認証情報ではありません。これらを使ってセッションを確立したり、APIリクエストを認可したりしないでください。`token`はBearerトークンやアクセストークンではありません。ログインやPDSアクセスを行う場合は、このハンドルからatproto OAuthの完全なフローを開始し、その検証済み結果を使用してください。

RPのOriginがclient IDになります。事前にatpassportのドメイン確認を完了してください。確認済みドメインの設定では、任意のプライバシーポリシーと利用規約リンクを登録できます。いずれもHTTPS URLで指定します。ハンドル検証のドメインでは登録ドメインまたはそのサブドメイン、ファイル検証・DNS TXT検証のドメインでは登録したホストと完全一致するホストに限られます。このホスト条件は、`oauthClientId` を起点に取得する OAuth メタデータの URL と atpassport callback URL にも適用されます。非対応ブラウザでは、`fallback` により後述するリダイレクト方式を引き続き利用できます。

## 1-2. ライブラリを使わない場合

ライブラリを使用せず、HTTPリダイレクトを通じて直接ハンドル情報を連携させることが可能です。

1. **認証画面へのリダイレクト**
   ランダムな `atpstate` を生成して（cookie などに）保存し、以下のURLにユーザーをリダイレクトさせます。
   - `https://atpassport.net/authentication`
   - **パラメータ**:
     - `callback`: 戻り先のURL。`https:` が必須です（`http:` は localhost のみ）。付けたクエリパラメータ（カスタムパラメータ）はそのまま返されます。
     - `atpstate`: CSRF対策用のランダムな文字列。必ず指定し、コールバックで照合してください。指定しないと、第三者が選んだハンドルをアプリに受け入れさせることができてしまいます。
     - `return_errors=1`（任意）: 「キャンセルして戻る」ボタンを表示します。`atpstate` と一緒に指定した場合だけ有効です。

   **リダイレクト例:**
   ```url
   https://atpassport.net/authentication?callback=https%3A%2F%2Fyour-app.com%2Fcallback&atpstate=xyz123&return_errors=1
   ```

2. **コールバックの処理**
   ユーザーがハンドルを選ぶと、指定した `callback` URLに以下のクエリパラメータを伴ってリダイレクトされます。
   - `username`: 選択されたハンドル / ユーザー名
   - `handle`: `username` と同じハンドル名
   - `did`: ハンドルのDID
   - `pdsurl`: PDSのURL
   - `atpstate`: 送信した文字列

   **コールバック例:**
   ```url
   https://your-app.com/callback?username=alice.atproto.site&handle=alice.atproto.site&did=did%3Aplc%3Axxx&pdsurl=https%3A%2F%2Fpds.example.com&atpstate=xyz123
   ```

   「キャンセルして戻る」が押された場合（`return_errors=1` のときのみ）は、ハンドルの代わりに `error=access_denied` と `atpstate` が付きます。ログイン画面に戻してください。

3. **コールバックの検証**
   - `atpstate` が保存した値と一致しなければ拒否し、照合後は保存した値を削除します。
   - パラメータはすべてユーザーが書き換えられます。`username` は atproto OAuth の開始にだけ使い、OAuth が返した本人情報だけを信頼してください。`did` や `username` からセッションを作らないでください。
   - `pdsurl` にサーバーからアクセスしないでください（SSRF）。OAuth が解決した PDS を使ってください。
   - カスタムパラメータは検証してから使ってください。たとえば戻り先は同一オリジン内のパスだけを許可します。

これらを利用して、ユーザーにハンドルの入力を強いることなく、スムーズなログイン体験を提供することが可能です。

> エンドユーザーが atpassport 経由で認証フローを進める際、そのドメインが atpassport に登録されていない場合は、ドメインの所有権が確認されていない旨の警告が表示されます。安心して利用していただくために、[開発者ポータル](/developers/verify) からドメインの登録を行うことをお勧めします。
> 場合によっては、運営者が登録された情報を却下する場合があります。

実際の挙動を確認できる[サンプルアプリケーション](/example)を用意しています。カスタムパラメータの受け渡し、キャンセル、コールバックの挙動をテストできます。

### 高レベル SDK と直接ログイン

`@atpassport/client` は、既存の `parseCallback()` の戻り値型を変えずに、FedCM・通常リダイレクト・`/directory` からの 1 クリック直接ログインを扱える高レベル API を提供します。

- **`passport.start(options?)`**: FedCM 有効時はネイティブ選択を優先し（利用者が閉じた場合は `null`）、非対応ブラウザや回復可能なエラー時は `fallbackUrl`（同一オリジンのみ許可）または `generateAuthUrl()` + `setAtpstateCookie()` で自動リダイレクトします。iframe 内では `embedded_context` を投げます。
- **`passport.startIfRequested(options?)`**: ブラウザの `/callback` 先頭で呼び出します。URL に設定済みの発行元と完全一致する `iss` があるときに `atpstate` を保存して `atpassport` へリダイレクトし、`true` を返します（`login_hint` は任意。不正・重複した `iss` / `login_hint` や、`username` / `handle` / `did` / `pdsurl` / `atpstate` / `error` との混在は `invalid_callback`、オリジン・パスの不一致は `callback_mismatch` になります）。`fallbackUrl` を指定した場合は `atpstate` を保存せず、`iss` / `login_hint` を付けた同一オリジンの URL へ置き換えます。
- **`passport.resolveCallback(options?)`**: ブラウザ向けの同期ヘルパーです。`atpstate` cookie の読み取り・削除と `parseCallback()` をまとめて行います（`currentUrl` で URL を上書き可能。`document` が必要で、iframe 内では `embedded_context` を投げます）。
- **`passport.createLoginRedirect(customParams?)`**: `Location` と `HttpOnly` の `Set-Cookie` を含む `302` `Response` を生成します。
- **`passport.createStartRedirectIfRequested(req, customParams?)`**: サーバーの `/callback` 先頭で呼び出します。有効な `iss` を含む GET リクエストで `302` `Response` を返し、開始パラメータがない場合は `null` を返します。非 GET は `method_not_allowed`、埋め込みリクエストは `embedded_context`、不正な `iss` や他パラメータとの混在は `invalid_callback`、オリジン・パスの不一致は `callback_mismatch` になります。
- **`passport.handleCallbackRequest(req)`**: サーバー向けの同期 `GET` コールバックハンドラーです（`{ result, setCookie }` を返します）。非 GET は `method_not_allowed`、埋め込みリクエストは `embedded_context` を投げます。
- **`<AtPassportButton />`**（`@atpassport/client/ui`）: 外部 CSS 不要のドロップイン React ボタンです（`.` と `./core` は React 非依存のままです）。

### 対応アプリ・OAuth `client_id` 同期・外部情報連携

開発者ポータルのドメイン設定から、以下の任意項目を設定できます。

- **外部アプリ情報の取得**: `at-store` / `TOKIMEKIアプリ` の公式 API（スクレイピング不使用）から説明文・アイコン・多言語情報・カテゴリを自動取得・キャッシュします。
- **OAuth `client_id` URL**: IP ピニング付きで OAuth client metadata JSON を取得し、`client_name` / `client_uri` / `policy_uri` / `tos_uri` を同期します（`logo_uri` は無視します）。`metadata.client_id` が入力 URL と一致することも検証します。既存または指定の `oauthClientId` がある間は、プライバシーポリシー・利用規約 URL を含む同期項目を手動で上書きできません（同期または解除操作で更新します）。
- **atpassport callback URL**: 既存のコールバック URL（`startIfRequested()` / `createStartRedirectIfRequested()` を先頭で呼び出す URL）または既存のログイン開始 URL を登録します。登録できる URL のホストは、ハンドル検証では登録ドメインまたはそのサブドメイン、ファイル検証・DNS TXT検証では登録したホストと完全一致するホストに限られます。遷移時に `iss` / `login_hint` が自動付与され、該当するアカウントがセッションに存在しない場合は通常の認証フローに戻り、エクスプレスパスが有効なら自動選択されます。
- **利用規約・プライバシーポリシーの同意管理**: atpassport の認証画面および対応アプリ一覧では登録された利用規約・プライバシーポリシーへのリンクを表示しますが、法的な同意の取得・証跡の記録・規約改定時の再同意管理は各アプリ側で行ってください。

## 2. 拡張機能による入力アシスト

Webアプリケーションのログインフォームなどで、ハンドル入力フィールド（`<input>`）に以下の属性を設定することを推奨します。

- **`name="handle"`** (最も推奨): 拡張機能が最も確実にフィールドを特定できます。
- **`id="handle"`**: 何らかの理由で `name="handle"` が動作しない場合の代替手段として利用できます。

これらを設定することで、atpassport拡張機能がフィールドを自動的に認識し、利用者が拡張機能からハンドルを選択した際に、React等の高度なフレームワークを使用しているサイトでも確実に値が反映されるようになります。

## よくある質問

### atpassportはatprotoアプリに何を追加しますか？

atpassportは、ユーザーが登録済みハンドルを選択し、そのハンドル、DID、PDS URLをcallbackに返すことで、アプリ側のOAuthフロー開始を補助します。

### @atpassport/clientライブラリは必須ですか？

必須ではありません。TypeScriptクライアントライブラリの利用を推奨しますが、atpassportの認証エンドポイントへの直接リダイレクトでも同じ流れを実装できます。

### アプリのホスト確認

開発者ポータルの新規アプリ登録で、ハンドル、ファイル、DNS TXTのいずれかを選択できます。DNS TXTの場合は、確認するホストが `app.example.com` なら `_atpassport.app.example.com` にTXTレコード `"did=did:plc:..."` を設定します。ファイル検証の場合は、確認するホストが `app.example.com` なら `https://app.example.com/.well-known/atpassport` にテキストファイルを配置し、内容を `atpassport-verification: <DID>`（例: `atpassport-verification: did:plc:...`）にします。値にはポータルが表示するDIDを使用してください。DNS・ファイル検証は登録したホストにのみ適用されます。

### なぜドメイン確認が必要ですか？

ドメイン確認を行うと、atpassport認証時の未確認ドメイン警告を避けられ、ユーザーに継続前の信頼シグナルを示せます。
