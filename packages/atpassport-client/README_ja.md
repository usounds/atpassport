# @atpassport/client

[atpassport](https://atpassport.net) は、atproto アプリのハンドル選択を補助するサービスです。この SDK を使うと、ブラウザの FedCM または Web リダイレクトで登録済みハンドルを選択できます。

[English](./README.md)

## インストール

```bash
npm install @atpassport/client
# or
pnpm add @atpassport/client
```

## 1. アプリから atpassport へログイン

アプリのログインボタンから atpassport を呼び出し、選択されたハンドルで AT Protocol OAuth を開始します。

本番で FedCM を利用するには、[開発者ポータル](https://atpassport.net/developers/verify) でドメインを確認してください。

### SPA

```ts
import { AtPassport } from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  lang: 'ja',
  fedcm: true,
});

// ログインボタン
async function login() {
  const result = await passport.start();
  if (result) await oauthClient.signIn(result.username);
}

// /callback
async function callback() {
  const result = passport.resolveCallback();
  await oauthClient.signIn(result.username);
}
```

FedCM が利用できない場合は Web リダイレクトに切り替わります。リダイレクトから戻る際の state 検証は SDK が行います。

### サーバー側のログイン

Next.js、Hono、Cloudflare Workers などの Fetch API 形式のハンドラーで利用できます。

```ts
import { AtPassport } from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: 'https://myapp.com/api/atpassport/callback',
  lang: 'ja',
});

// GET /api/atpassport/login
export function login() {
  return passport.createLoginRedirect();
}

// GET /api/atpassport/callback
export async function callback(req: Request) {
  const { result, setCookie } = passport.handleCallbackRequest(req);
  const authUrl = await oauthClient.authorize(result.username);
  return new Response(null, {
    status: 303,
    headers: { Location: authUrl.toString(), 'Set-Cookie': setCookie },
  });
}
```

ブラウザで FedCM を使い、非対応時にサーバー側へ移動する場合は `passport.start({ fallbackUrl: '/api/atpassport/login' })` を使います。

### React ログインボタン

```tsx
import { AtPassportButton } from '@atpassport/client/ui';

<AtPassportButton
  passport={passport}
  onSelect={(result) => oauthClient.signIn(result.username)}
/>
```

## 2. アプリと atpassport の双方向ログイン

上記のログインに加えて、atpassport の対応アプリ一覧からアプリのログインを開始できます。

開発者ポータルで直接ログインを有効にし、アプリのコールバック URL またはログイン開始 URL を登録してください。開始時に atpassport が `iss`・`login_hint`・`boarding_token` を追加します。

```text
https://myapp.com/callback?iss=https%3A%2F%2Fatpassport.net&login_hint=alice.bsky.social&boarding_token=<token>
```

`boarding_token` は 43 文字の base64url トークン（`[A-Za-z0-9_-]{43}`）です。有効期限は5分で1回限り、atpassport のセッション UUID、登録済みコールバック URL・ドメイン、対象の DID・ハンドル・PDS URL、アプリの origin に紐づきます。利用には atpassport 側のセッション Cookie が必要で、使用時にアトミックに消費されるため再利用できません。URL クエリに含まれるため、ログへ記録せず、Referer などから漏れないように扱い、未検証の入力として扱ってください。

SDK は発行元を照合し、`login_hint` と `boarding_token` を検証します（どちらも任意で最大1個。`boarding_token` は上記形式に一致する必要があります）。`startIfRequested()` と `createStartRedirectIfRequested()` は、`login_hint` と `boarding_token` の両方を atpassport の認証ページへ自動で引き継ぎ（atpassport に渡すコールバック URL からは除去し）ます。独自実装でも両方を引き継ぐ必要があり、`boarding_token` を引き継がないと自動完了は行われず通常のハンドル選択になります。

セッション内に該当するハンドルがあり、コールバック URL が登録済みログイン URL と一致し、そのセッションでアプリの origin が確認済みで、`boarding_token` が有効な場合、atpassport はアカウント選択を省略して直接ログインを自動完了します。アプリの origin を初めて利用するときは、atpassport の認証ページに利用規約・プライバシーポリシーへのリンク（登録されている場合）を含む初回利用通知パネルがインライン表示されます。ユーザーはハンドルを選択または登録するとそのまま続行でき、別のモーダルで再確認する画面はありません。確認はサーバー側でセッション内のアプリ origin ごとに記録され、同じ origin からの以降の開始では通知をスキップします。

`iss`・`login_hint`・`boarding_token` は予約済みのコールバックパラメータです。`requiredParams` / `customParams` に含めると `reserved_param` になり、`parseCallback()` はこれらのいずれかを含むコールバックを `invalid_callback` で拒否します。

### SPA

1 の例のコールバックを次のように変更します。

```ts
async function callback() {
  if (passport.startIfRequested()) return;

  const result = passport.resolveCallback();
  await oauthClient.signIn(result.username);
}
```

`start()` / `startIfRequested()` / `resolveCallback()` は、`window.self !== window.top`（クロスオリジンの `SecurityError` を含む）を検出すると `AtPassportError`（コード: `embedded_context`）を投げて iframe 内での実行を自動で拒否します。

### サーバー側

1 の例のコールバックを次のように変更します。

```ts
export async function callback(req: Request) {
  const redirect = passport.createStartRedirectIfRequested(req);
  if (redirect) return redirect;

  const { result, setCookie } = passport.handleCallbackRequest(req);
  const authUrl = await oauthClient.authorize(result.username);
  return new Response(null, {
    status: 303,
    headers: { Location: authUrl.toString(), 'Set-Cookie': setCookie },
  });
}
```

`requiredParams` を使う場合は、開始時にも必要な値を指定します。

- SPA: `passport.startIfRequested({ customParams: { returnTo: '/home' } })`
- サーバー: `passport.createStartRedirectIfRequested(req, { returnTo: '/home' })`

## 共通の注意事項

- 受け取ったハンドルはログイン補助情報です。AT Protocol OAuth の完了後にアプリのセッションを発行してください。返された DID や PDS URL を認証やサーバーからのアクセスに使用しないでください。
- `iss`・`login_hint`・`boarding_token` は未検証の入力として扱ってください。`boarding_token` はログへ記録せず、第三者のリソースへ渡して `Referer` から漏れないようにしてください。短命・1回限りのトークンであり、それ自体は認証結果ではありません。
- `createLoginRedirect()` と `createStartRedirectIfRequested()` は `Cache-Control: no-store`、`X-Frame-Options: DENY`、`Content-Security-Policy: frame-ancestors 'none'` を自動付与します。サーバーヘルパーは `Sec-Fetch-Dest` が `iframe` / `frame` / `fencedframe` / `embed` / `object` のリクエストも `AtPassportError`（コード: `embedded_context`）で拒否します。
- HTML を返すログイン開始・コールバックページにも `Content-Security-Policy: frame-ancestors 'none'` と `X-Frame-Options: DENY` を設定してください（既存 CSP に統合します）。
- `callbackUrl` が plain HTTP の loopback（`http://localhost` / `http://127.0.0.1` / `http://[::1]`）の場合、Cookie オプションは自動的に `{ name: 'atpstate', secure: false }` がデフォルトになります。`https://localhost` を含む HTTPS URL では `__Host-atpstate` と `Secure` が維持されます。
- エラーハンドラー（`catch` など）で Cookie を削除する際は、`passport.clearAtpstateCookie()` を使うとインスタンスの Cookie 設定に一致する `Set-Cookie` ヘッダーを得られます。
- Next.js standalone・Docker・Cloud Run などのリバースプロキシ構成で `req.url` が `http://0.0.0.0:3000` のような内部ホストになる場合は、`new AtPassport({ ..., trustCallbackOrigin: true })` を指定してください。`Host` / `X-Forwarded-Host` ヘッダーは信用せず、`req.url` の `pathname` と `search` を設定済みの `callbackUrl` のオリジンに載せ替えて `pathname` を厳密に検証します。
- カスタムパラメータをリダイレクト先に使用する場合は、同一オリジンの安全な URL であることを検証してください。
- `AtPassportError.code` でエラーを判別できます。キャンセルは `access_denied`、state の欠落・不一致は `missing_state` / `state_mismatch`、iframe などの埋め込み要求は `embedded_context` です。

API の変更履歴は [CHANGELOG.md](./CHANGELOG.md) を参照してください。

## AI コーディングアシスタント向けプロンプト例

### アプリから atpassport へログイン

```text
既存の atproto アプリに @atpassport/client を導入してください。
アプリのログインボタンからハンドルを選択し、既存の AT Protocol OAuth を開始する構成にしてください。

- アプリの構成に合わせて start / resolveCallback、または createLoginRedirect / handleCallbackRequest を使う。
- FedCM が利用できない場合は Web リダイレクトを使う。
- state 検証、キャンセル処理、OAuth 完了後のセッション発行を適切に実装する。
- ログイン開始・コールバックページのクリックジャッキング対策を行う。
- 通常ログイン、キャンセル、不正な state のテストを実行する。
```

### 双方向ログイン

```text
既存の atproto アプリに @atpassport/client を使った双方向ログインを実装してください。
アプリのログインボタンに加え、atpassport の対応アプリ一覧からもログインを開始できるようにしてください。

- 既存の認証処理を確認し、SPA では start / resolveCallback、サーバーでは createLoginRedirect / handleCallbackRequest を使う。
- コールバック検証前に SPA では startIfRequested()、サーバーでは createStartRedirectIfRequested(req) を呼び、開始時はリダイレクトして処理を終了する。
- requiredParams がある場合は検証済みの値を開始時に指定する。
- iframe 内の開始を拒否し、開始・コールバックページに frame-ancestors 'none' と X-Frame-Options: DENY を設定する。
- iss、login_hint、boarding_token、コールバックのハンドルを未検証の情報として扱い、既存の AT Protocol OAuth 完了後にセッションを発行する。
- 通常ログイン、直接ログイン、キャンセル、不正な iss や boarding_token、state 欠落・不一致、iframe 内での開始をテストする。
- 開発者ポータルに登録する実際の HTTPS ログイン URL とテスト結果を報告する。
```

## 0.2.x から 1.0 への移行

1.0 では、セキュリティの既定値を厳しくし、公開 API を確定させました。atpassport のサービスは 0.2.x でも引き続き動作するので、都合のよいタイミングで移行してください。要約は [CHANGELOG.md](./CHANGELOG.md) にあります。

アプリのルートで、次のプロンプトを AI コーディングアシスタント（Claude Code、Cursor、Copilot など）に貼り付けてください。

```text
このプロジェクトの @atpassport/client を 0.2.x から 1.0 に移行してください。
まずパッケージを使っている箇所をすべて洗い出し、次の変更を順に適用してください。
関係のないコードは変更しないでください。
ドキュメント: https://github.com/usounds/atpassport/blob/main/packages/atpassport-client/README_ja.md

1. 新しいバージョンを入れる：`npm install @atpassport/client`
   （プロジェクトのパッケージマネージャーを使う）。Node.js 20 以上が必要。

2. CSRF の state（最重要）。`parseCallback(url, expectedState)` は保存済みの
   `atpstate` が必須になり、値がなければ失敗する。0.2.x では省略したとき
   （undefined・null を渡したときも）検証が黙って省略されていた。
   - すべての `generateAuthUrl()` / `generateAddUrl()` の直後に `atpstate` を
     保存する。ブラウザでは `setAtpstateCookie(atpstate)`、サーバーでは
     `Set-Cookie: serializeAtpstateCookie(atpstate)` を送る。
   - コールバックでは `readAtpstateCookie(...)`（ブラウザは `document.cookie`、
     サーバーは `request.headers.get('cookie')`）で読み、`parseCallback` の
     第 2 引数に渡す。
   - そのあと削除する。ブラウザでは
     `document.cookie = clearAtpstateCookie({ httpOnly: false })`、サーバーでは
     `Set-Cookie: clearAtpstateCookie()`。
   - 自前で書いている `atpstate` の cookie は、保存側・読み出し側の両方とも
     これらのヘルパーに置き換える。cookie 名の既定は `__Host-atpstate`
     （https のみ）。http でのローカル開発では、すべてのヘルパーに
     `{ name: 'atpstate' }` を、`serializeAtpstateCookie`・`clearAtpstateCookie`
     には `secure: false` も渡す。
   - `parseCallback` には `Request` や `URL` も渡せる。Express や Fastify では、
     相対パスの `req.url` ではなく絶対 URL を渡す。
   - `missing_state`（cookie の期限切れ、別のブラウザで開いた）は
     「ログインをやり直してもらう」扱いにする。

3. `requiredParams` は配列になった：`{ returnTo: 'string' }` を
   `['returnTo']` に変える。TypeScript でも `generateAuthUrl()` /
   `generateAddUrl()` にそのキーが必須になり、`result.customParams.returnTo` は
   `string` 型になる。

4. `AtPassportIcon` は `@atpassport/client/ui` から読み込む。パッケージの
   ルートは React を読み込まなくなった。`AtPassportUI` は引き続きルートから
   読み込める。

5. エラーはすべて、安定した `code` を持つ `AtPassportError` になった。
   `err.message` を見ている判定を `err.code` に置き換える：
   - "Missing required custom parameters" -> `missing_params`
   - "Reserved callback parameters cannot be used" -> `reserved_param`
   - "Callback URL origin/pathname mismatch" -> `callback_mismatch`
   - "Missing atpstate" -> `missing_state`
   - "Invalid atpstate" -> `state_mismatch`
   - "Invalid atpassport handle assist token" -> `invalid_token`
   - "Web Crypto API is required" -> `crypto_unavailable`
   新しいコード：`invalid_options`、`invalid_callback`、`access_denied`、
   `service_error`。

6. `parseCallback` は `username`/`handle`・`did`・`pdsurl` を検証し、欠けて
   いたり形式が不正だったりすると `invalid_callback` を投げる。戻り値の型は
   `string | null` から `string` になり、`username`/`handle` は常に小文字。
   不要になった null チェックと `.toLowerCase()` を削除する。

7. `generateAuthUrl(customParams, { handle })` の第 2 引数を削除する。
   使われていなかった。`generateAddUrl(handle, customParams)` はそのままでよい。

8. `callbackUrl`（指定していれば `baseUrl`・`fedcm.configURL` も）は
   `https:` の絶対 URL にする。`http:` は localhost のみ可。そうでないと
   `new AtPassport()` が `invalid_options` を投げる。
   `${window.location.origin}/callback` のようにオリジンから組み立てる。

9. キャンセル：atpassport に「キャンセルして戻る」ボタンが表示されるように
   なった。`parseCallback` が投げる、code が `access_denied` の
   `AtPassportError` を捕まえ、ログイン画面に戻す。`error` は予約済みの
   パラメータ名になった（`username`・`handle`・`did`・`pdsurl`・`atpstate`
   と同様）ので、`error` という名前のカスタムパラメータは名前を変える。

次のセキュリティ上の問題が見つかった場合は、あわせて直してください：
- atproto の OAuth が終わる前に `did` / `username` からセッションやログイン
  状態を作っている。これらはユーザーが書き換えられるヒントなので、
  `username` は OAuth への入力としてのみ使う。
- サーバーから `pdsUrl` にアクセスしている（SSRF）。OAuth が解決した PDS を使う。
- `returnTo` などのカスタムパラメータを検証せずにリダイレクト先にしている
  （オープンリダイレクト）。自サイトのオリジン内のパスだけを許可する。

変わらないもの：`generateAddUrl`、FedCM の API（`requestHandleAssist`、
`isHandleAssistSupported`、`parseHandleAssistToken`、`fillInputValue`、
`fedcm` オプション）、`AtPassportUI`、成功時のコールバックパラメータ。

終わったら、型チェック・テスト・lint を実行し、変更した内容と移行できなかった
箇所を報告してください。
```
