# @atpassport/client

[@passport](https://atpassport.net) は、atproto エコシステム向けの各アプリケーションでハンドル入力を不要とするためのサービスです。
このクライアントライブラリを使うことで、あなたのWebアプリに、@passport を利用した「ハンドル入力のアシスト機能」を組み込むことができます。

*For the English documentation, please see [README.md](./README.md).*

## 特徴
- React非依存のコア（`@atpassport/client` は Node・エッジランタイム・ブラウザで動作。Reactコンポーネントは `@atpassport/client/ui` から）
- v1.1.0 高レベル API（`start`、`resolveCallback`、`createLoginRedirect`、`handleCallbackRequest`、`<AtPassportButton />`）
- 搭乗ゲート対応（`atpassport.net/directory` からの 1 クリック起動：`postMessage` / サーバー向け `POST`）
- 型付きエラー（機械判定用の `code` を持つ `AtPassportError`）
- サーバー用（`HttpOnly`）とブラウザ用の atpstate cookie ヘルパー
- キャンセルへの対応（@passport でキャンセルされると `access_denied`）
- OAuthライクなセキュアな連携フロー（CSRF対策のための `atpstate` 対応）
- 複数のカスタムパラメータの引き回し（コールバックに付与したパラメータが自動で返却されます）

## インストール

```bash
npm install @atpassport/client
# or
pnpm add @atpassport/client
```

0.2.x から更新する場合は [0.2.x から 1.0 への移行](#02x-から-10-への移行) を参照してください。

## 使い方

流れは 2 段階です。ユーザーを @passport に送り、戻ってきたコールバックを検証します。その間 `atpstate` を保存しておき、コールバックを CSRF 対策として照合します。どちらの段階もブラウザとサーバーのどちらで行ってもよいので、アプリの構成に合う例を選んでください。

> [!WARNING]
> **コールバックは認証ではありません。** `username`・`did`・`pdsurl` とカスタムパラメータは URL パラメータで届くため、ユーザー自身が書き換えられます。`atpstate` が証明するのは「このブラウザのログイン試行に対するコールバックである」ことだけです。
> - `username` は atproto OAuth への入力としてのみ使い、OAuth が返した本人情報だけを信頼してください。**`did` や `username` からセッションを作らないでください。**
> - **`pdsUrl` にサーバーからアクセスしないでください**（SSRF）。OAuth が解決した PDS を使ってください。
> - **カスタムパラメータは検証してから使ってください。** たとえば `returnTo` は同一サイト内の相対パスだけを許可します（オープンリダイレクト対策）。

### ブラウザだけのアプリ（SPA・静的サイト）

すべてブラウザで完結します。`@atproto/oauth-client-browser` などと組み合わせて使えます。

```typescript
import {
  AtPassport,
  AtPassportError,
  setAtpstateCookie,
  readAtpstateCookie,
  clearAtpstateCookie,
} from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`, // 必須: 戻り先の絶対URL
  lang: 'ja',                   // 任意: 'en', 'ja', 'pt', 'de', 'fr', 'es'
  requiredParams: ['returnTo'], // 任意: 必ず往復させるカスタムパラメータ名
});

// 1. 「@passportでログイン」ボタン
export function login() {
  // 'returnTo' は型チェックと実行時の両方で必須
  const { url, atpstate } = passport.generateAuthUrl({ returnTo: '/home' });
  setAtpstateCookie(atpstate); // __Host-atpstate、Secure、SameSite=Lax、Max-Age=600（https のみ）
  window.location.assign(url);
}

// 2. /callback ページ
export async function handleCallback() {
  const expectedState = readAtpstateCookie(document.cookie);
  document.cookie = clearAtpstateCookie({ httpOnly: false }); // state は使い捨て
  try {
    // 保存した state は必須です（"" なら失敗します）。
    const result = passport.parseCallback(window.location.href, expectedState);

    // カスタムパラメータは書き換え可能。検証せずにリダイレクト先にしない
    const returnTo = safeReturnTo(result.customParams.returnTo);

    // username はヒントにすぎない。atproto の OAuth を続行し、その結果だけを信頼する
    await oauthClient.signIn(result.username, { state: returnTo });
  } catch (err) {
    if (err instanceof AtPassportError && err.code === 'access_denied') {
      window.location.replace('/login'); // @passport で「キャンセル」が押された
      return;
    }
    throw err;
  }
}
```

### サーバーのあるアプリ（Next.js、Hono、Remix、Cloudflare Workers など）

サーバーがあれば、state をスクリプトから読めない `HttpOnly` の cookie に保存できます。Fetch 形式のハンドラの例です。

```typescript
import {
  AtPassport,
  AtPassportError,
  serializeAtpstateCookie,
  readAtpstateCookie,
  clearAtpstateCookie,
} from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: 'https://myapp.com/api/atpassport/callback',
  lang: 'ja',
  requiredParams: ['returnTo'],
});

// GET /api/atpassport/login
export async function login(req: Request) {
  const { url, atpstate } = passport.generateAuthUrl({ returnTo: '/home' });
  return new Response(null, {
    status: 302,
    headers: {
      Location: url,
      // HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600
      'Set-Cookie': serializeAtpstateCookie(atpstate),
    },
  });
}

// GET /api/atpassport/callback
export async function callback(req: Request) {
  const headers = new Headers({ 'Set-Cookie': clearAtpstateCookie() }); // state は使い捨て
  try {
    // Request をそのまま渡せます
    const result = passport.parseCallback(req, readAtpstateCookie(req.headers.get('cookie')));
    const returnTo = safeReturnTo(result.customParams.returnTo);
    const authUrl = await oauthClient.authorize(result.username, { state: returnTo });
    headers.set('Location', authUrl.toString());
    return new Response(null, { status: 302, headers });
  } catch (err) {
    if (err instanceof AtPassportError && err.code === 'access_denied') {
      headers.set('Location', '/login'); // @passport で「キャンセル」が押された
      return new Response(null, { status: 302, headers });
    }
    throw err;
  }
}
```

> [!TIP]
> Express や Fastify のように `req.url` が相対パスになるフレームワークでは、`` `${req.protocol}://${req.get('host')}${req.originalUrl}` `` のように絶対 URL を組み立てて渡してください。`parseCallback` はこれを `callbackUrl` と照合します。

両方を組み合わせることもできます。ブラウザから `setAtpstateCookie` を使ってリダイレクトし、サーバーで `readAtpstateCookie` と `clearAtpstateCookie()` を使って検証します。

### `returnTo` の検証

どちらの例でも、次の関数で自サイトのオリジン内のパスだけを許可しています。

```typescript
/**
 * 文字列の比較では "/\t/evil.example" や "/..//evil.example" のような細工を
 * 見逃すため、ブラウザと同じ方法で URL として解析する。
 */
function safeReturnTo(value: string): string {
  const appOrigin = 'https://myapp.com';
  try {
    const url = new URL(value, appOrigin);
    if (url.origin !== appOrigin || url.pathname.startsWith('//')) return '/';
    return url.pathname + url.search + url.hash;
  } catch {
    return '/';
  }
}
```

### atpstate の cookie ヘルパー

| 関数 | 実行場所 | 用途 |
| :--- | :--- | :--- |
| `setAtpstateCookie(atpstate, options?)` | ブラウザ | `document.cookie` で書き込む（`HttpOnly` は付かない） |
| `serializeAtpstateCookie(atpstate, options?)` | サーバー | `Set-Cookie` の値を作る。既定は `__Host-atpstate=…; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax` |
| `readAtpstateCookie(cookies, options?)` | 両方 | `document.cookie` または `Cookie` ヘッダーから state を読む。ない場合は `""` |
| `clearAtpstateCookie(options?)` | 両方 | cookie を削除する文字列を作る。サーバーでは `Set-Cookie` で送り、ブラウザでは `document.cookie = clearAtpstateCookie({ httpOnly: false })` とする |

`options` は `name`（既定 `"__Host-atpstate"`）、`path`（既定 `"/"`）、`domain`、`maxAge`（秒、既定 600）、`secure`、`httpOnly`（`serializeAtpstateCookie`・`clearAtpstateCookie` のみ、既定 `true`）です。

- **`__Host-` を使う理由：** ブラウザは、`Secure` 付き・`Path=/`・`Domain` なしの場合にしか `__Host-` の cookie を受け付けません。そのため、サブドメインから cookie を置いたり上書きしたりできません（cookie tossing 対策）。本番では既定のまま使ってください。この規則に反するオプションを渡すと、ブラウザに黙って捨てられる代わりに `invalid_options` を投げます。
- **http でのローカル開発：** `__Host-` は https が必要です。`{ name: 'atpstate' }` を**すべての**ヘルパーに渡してください（`serializeAtpstateCookie`・`clearAtpstateCookie` には `secure: false` も）。たとえば `location.protocol === 'http:'` や `NODE_ENV !== 'production'` のときだけ切り替えます。
- `SameSite` は常に `Lax` です。`Strict` にすると @passport から戻るときに cookie が送られません。

### キャンセルへの対応

このライブラリを使うと、@passport に「エラーのコールバックに対応している」ことが伝わり、@passport 側に **「キャンセルして（あなたのドメイン）に戻る」** ボタンが表示されます。押されるとコールバックに `?error=access_denied&atpstate=...` が届き、`parseCallback` は state を検証したうえで、code が `access_denied` の `AtPassportError` を投げます。ログイン画面に戻してください。

将来 @passport がほかの `error` を返した場合は `service_error` になります。`err.serviceError` には、値が単純なコード（`/^[a-z0-9_]{1,64}$/`）の場合だけ入ります。元の値が `err.message` に含まれることはありません。

### エラー処理

このライブラリが投げるエラーはすべて `AtPassportError` です。`error.message` はバージョン間で変わる可能性があるため、`error.code` で分岐してください。

| `code` | 発生条件 |
| :--- | :--- |
| `invalid_options` | `callbackUrl`・`baseUrl`・FedCM の `configURL` が `https:` の URL ではない（`http:` は localhost のみ可）、`lang` が未対応、`generateAddUrl` にハンドルでも DID でもない値を渡した、または cookie ヘルパーのオプションが不正 |
| `reserved_param` | `username`・`handle`・`did`・`pdsurl`・`atpstate`・`error`・`atpboarding` をカスタムパラメータに使用した |
| `missing_params` | `requiredParams` のパラメータが欠けている、または空 |
| `callback_mismatch` | コールバックのオリジンまたはパスが `callbackUrl` と一致しない |
| `missing_state` | URLに `atpstate` がない、または `expectedState` が空 |
| `state_mismatch` | `atpstate` が `expectedState` と一致しない（CSRFの可能性） |
| `access_denied` | ユーザーが @passport でキャンセルした |
| `service_error` | @passport がそのほかの `error` を返した（`err.serviceError` を参照） |
| `invalid_callback` | `parseCallback` に渡した URL が絶対URLではない、または `username`/`handle`・`did`・`pdsurl` が欠けている・規則に合わない（[基本パラメータ](#基本パラメータparsecallback-で自動取得されるもの) を参照） |
| `invalid_token` | FedCMの入力補助トークンを解析できない、またはその `username`・`did` が `parseCallback` と同じ規則に合わない |
| `crypto_unavailable` | Web Crypto API が利用できない |
| `boarding_unavailable` | 搭乗ゲートを開始できない（`window.opener` がない、または閉じられている） |
| `boarding_timeout` | 搭乗ゲートの `postMessage` チケット待機がタイムアウトした |
| `invalid_ticket` | 搭乗チケットが欠落・期限切れ・使用済み・不正 |
| `invalid_origin` | リクエストの `Origin` または `Sec-Fetch-*` ヘッダーが @passport のオリジンと一致しない |
| `method_not_allowed` | `handleCallbackRequest()` が `GET` / `POST` 以外の HTTP メソッドを受け取った |

## 高レベル API（v1.1.0）

### ブラウザ完結（SPA）

```typescript
import { AtPassport } from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  fedcm: true,
});

// ログインボタン（FedCM → 非対応・エラー時は自動リダイレクト。キャンセル時は null）
const picked = await passport.start();
if (picked) await oauthClient.signIn(picked.username);

// /callback ページ（搭乗ゲート ?atpboarding=1 と通常リダイレクト帰りを自動判別）
const result = await passport.resolveCallback();
await oauthClient.signIn(result.username);
```

### サーバーあり（Next.js / Hono / Cloudflare Workers）

```typescript
// ブラウザのログインボタン（fallbackUrl は同一オリジンのみ許可）
const picked = await passport.start({ fallbackUrl: '/api/atpassport/login' });
if (picked) await startOAuth(picked.username);

// GET /api/atpassport/login
export const GET = () => passport.createLoginRedirect();

// GET / POST /api/atpassport/callback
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

### React ドロップインボタン（`@atpassport/client/ui`）

```tsx
import { AtPassportButton } from '@atpassport/client/ui';

<AtPassportButton
  passport={passport}
  onSelect={(result) => oauthClient.signIn(result.username)}
/>
```

## UI組み込み用の標準テキスト・アイコン

開発者が独自のUI（例: 「@passportでログイン」ボタン）を実装しやすいように、多言語の標準テキストとSVGアイコンの定数 `AtPassportUI` をエクスポートしています。

```typescript
import { AtPassportUI } from '@atpassport/client'; // React非依存
import { AtPassportIcon } from '@atpassport/client/ui'; // Reactコンポーネント

// 日本語のテキスト
console.log(AtPassportUI.ja.title); // "@passportでログイン"
console.log(AtPassportUI.ja.description); // "@passportは、各atprotoアプリでハンドルを都度入力する手間が省ける共通ハンドルマネージャーです。"

// 英語のテキスト
console.log(AtPassportUI.en.title); // "Login with @passport"
console.log(AtPassportUI.en.description); // 英語の説明文...

// Standard Icon (SVG String)
const svgString = AtPassportUI.iconSvg;

// Use it in your React component
// <AtPassportIcon size={24} />
```

## FedCM（ブラウザ標準アカウント選択）による入力アシスト

Chrome / Chromium 141 以降のブラウザでは、W3C 標準の **FedCM (Federated Credential Management API)** を利用したネイティブなアカウント選択シートを表示できます。
ユーザーはブラウザのUIから登録済みのハンドルをワンタップで選択でき、拡張機能のインストールや外部サイトへのモーダルリダイレクトなしにスムーズに入力アシストを受けられます。

### 1. 基本的な使い方

`requestHandleAssist()` に `fallback` を渡すことで、FedCM対応ブラウザ（Chrome等）ではネイティブダイアログが、非対応ブラウザ（Safari, Firefox等）ではWebリダイレクト認証が自動で動作します。

```typescript
import { AtPassport, setAtpstateCookie } from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: 'https://myapp.com/api/atpassport/callback',
  fedcm: true,
});

button.addEventListener('click', async () => {
  const input = document.querySelector<HTMLInputElement>('input[name="handle"]');

  const result = await passport.requestHandleAssist({
    targetInput: input ?? undefined,
    fallback: async () => {
      // 非対応ブラウザ用: 従来のWeb認証ページへリダイレクト
      const { url, atpstate } = passport.generateAuthUrl();
      setAtpstateCookie(atpstate);
      window.location.href = url;
      return null;
    },
  });

  if (result) {
    await startAtprotoOAuth(result.username);
  }
});
```

> [!TIP]
> **`passport.isHandleAssistSupported()` について**:
> 「全ブラウザ共通のログインボタン」では上記のように常にボタンを表示して `fallback` に任せる設計を推奨します。`isHandleAssistSupported()` は、入力欄の右端に「ブラウザ標準で補完する」専用のアイコンボタンなどを条件付きで追加表示したい場合に利用してください。

### 2. 受け取りデータの仕様 (`HandleAssistResult`)

`requestHandleAssist()` が成功すると、以下のプロパティを含むオブジェクトが返されます（利用者がダイアログを閉じた場合は `null`）：

| プロパティ | 型 | 説明 |
| :--- | :--- | :--- |
| `username` | `string` | 選択された Bluesky / atproto ハンドル名・ユーザー名（例: `alice.bsky.social`） |
| `did` | `string` | 選択されたハンドルに関連するDID。OAuth完了までは未検証の候補として扱います。 |
| `token` | `string` | シリアライズされたFedCM入力アシスト用データ。Bearerトークン、アクセストークン、認証情報ではありません。 |

> [!NOTE]
> - **自動入力 (`targetInput`)**: `targetInput` に `<input>` 要素を指定した場合、選択完了時にユーザー名（ハンドル）の入力および `input` / `change` イベントの発行が自動で行われます（React等のステート管理とも正しく同期されます）。
> - **キャンセル時の挙動**: ユーザーがブラウザのアカウント選択ダイアログを閉じた場合（Escキーやダイアログ外クリック）、`fallback` は発火せず静かに `null` を返します。これにより、キャンセル時に不要なフォールバック画面が勝手に開くのを防ぎます。
> - **セキュリティ境界**: FedCMの結果はハンドル選択を補助する情報であり、認証情報ではありません。`username`、`did`、`token`を使ってログインセッションを確立したり、APIリクエストを認可したりしないでください。返された`username`からatproto OAuthを完了し、その検証済み結果を使用してください。`token`はBearerトークンやアクセストークンではありません。

### 3. 本番利用におけるドメイン確認

本番環境で FedCM を利用するには、利用側Webサイトの Origin が [@passport 開発者ポータル](https://atpassport.net/developers/verify) で所有権確認（DNS TXTレコードまたは HTTP ファイル検証）されている必要があります。
ドメイン確認を完了すると、ブラウザのアカウント選択ダイアログに利用規約やプライバシーポリシーのリンクを表示させることも可能です。

---

## パラメータ・プレースホルダーの解説

@passport からコールバック URL にリダイレクトされる際、以下の情報が URL パラメータとして付与されます。

### 基本パラメータ（`parseCallback` で自動取得されるもの）

いずれも **ユーザーが @passport で選んだヒントであり、検証済みの本人情報ではありません**（[使い方](#使い方) の警告を参照）。

- **`username`**: ユーザーが選んだハンドル（例: `alice.bsky.social`）。atproto の OAuth に渡してください。atproto の仕様で禁止されている TLD（`.alt`・`.arpa`・`.example`・`.internal`・`.invalid`・`.local`・`.localhost`・`.onion`）のハンドルは拒否します。解決すると内部のホストに接続してしまうためです。`.test` は開発用に許可しています。
- **`handle`**: `username` と同じ値。
- **`did`**: @passport がそのハンドルに紐付けている DID（例: `did:plc:xxxxxxxx`）。未検証のため、ユーザーの本人情報として使わないでください。受け付けるのは `did:plc` と、ホスト名だけの `did:web` です。`did:web` のホストには `pdsurl` と同じ規則を適用し、ポート指定は localhost の場合だけ認めます。
- **`pdsurl`**: @passport がそのハンドルに紐付けている PDS の URL。未検証のため、サーバーからアクセスしないでください。`parseCallback` は、公開されたホストの `https:` の URL だけを受け付けます。プライベートや予約済みの IP アドレス、IPv6 アドレスの直接指定、ドットを含まないホスト名、特殊用途の TLD（`.internal`・`.local` など）、認証情報入りの URL は拒否します。`callbackUrl` 自体が localhost の場合に限り、localhost も可です。

FedCM のトークン解析（`parseHandleAssistToken`）も、`username` と `did` に同じ規則を適用します。
- **`atpstate`**: `generateAuthUrl()` / `generateAddUrl()` が生成する CSRF 対策用のステート文字列。

※ `@atpassport/client` を使った標準の `generateAuthUrl` → `parseCallback` フローでは、@passport は安全に `&username=...` のように標準的なクエリパラメータとして追記する形を採っているため、`parseCallback()` を使うことで、全ての情報を簡単に受け取ることができます。

---

## 0.2.x から 1.0 への移行

1.0 では、セキュリティの既定値を厳しくし、公開 API を確定させました。@passport のサービスは 0.2.x でも引き続き動作するので、都合のよいタイミングで移行してください。要約は [CHANGELOG.md](./CHANGELOG.md) にあります。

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
   - "Invalid @passport handle assist token" -> `invalid_token`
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

9. キャンセル：@passport に「キャンセルして戻る」ボタンが表示されるように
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
