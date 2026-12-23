# @atpassport/client

[@passport](https://atpassport.net) は、atproto エコシステム向けの各アプリケーションでハンドル入力を不要とするためのサービスです。
このクライアントライブラリを使うことで、あなたのWebアプリに、@passport を利用した「ハンドル入力のアシスト機能」を組み込むことができます。

*For the English documentation, please see [README.md](./README.md).*

## 特徴
- React非依存のコア（`@atpassport/client` は Node・エッジランタイム・ブラウザで動作。Reactアイコンは `@atpassport/client/ui` から）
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

流れは 2 段階です。ユーザーを @passport に送り、戻ってきたコールバックを検証します。その間 `atpstate` を保存しておき、コールバックを CSRF 対策として照合します。

> [!WARNING]
> **コールバックは認証ではありません。** `username`・`did`・`pdsurl` とカスタムパラメータは URL パラメータで届くため、ユーザー自身が書き換えられます。`atpstate` が証明するのは「このブラウザのログイン試行に対するコールバックである」ことだけです。
> - `username` は atproto OAuth への入力としてのみ使い、OAuth が返した本人情報だけを信頼してください。**`did` や `username` からセッションを作らないでください。**
> - **`pdsUrl` にサーバーからアクセスしないでください**（SSRF）。OAuth が解決した PDS を使ってください。
> - **カスタムパラメータは検証してから使ってください。** たとえば `returnTo` は同一サイト内の相対パスだけを許可します（オープンリダイレクト対策）。

### 方法 A: サーバーからリダイレクトする（推奨）

state をスクリプトから読めない `HttpOnly` の cookie に保存できます。Fetch 形式のハンドラ（Next.js の Route Handler、Hono、Remix、Cloudflare Workers など）の例です。

```typescript
import {
  AtPassport,
  AtPassportError,
  serializeAtpstateCookie,
  readAtpstateCookie,
  clearAtpstateCookie,
} from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: 'https://myapp.com/api/atpassport/callback', // 必須: 戻り先の絶対URL
  lang: 'ja',                   // 任意: 'en', 'ja', 'pt', 'de', 'fr', 'es'
  requiredParams: ['returnTo'], // 任意: 必ず往復させるカスタムパラメータ名
});

// GET /api/atpassport/login
export async function login(req: Request) {
  // 'returnTo' は型チェックと実行時の両方で必須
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
    // Request をそのまま渡せます。保存した state は必須です（"" なら失敗します）。
    const result = passport.parseCallback(req, readAtpstateCookie(req.headers.get('cookie')));

    // カスタムパラメータは書き換え可能。検証せずにリダイレクト先にしない
    const returnTo = safeReturnTo(result.customParams.returnTo);

    // username はヒントにすぎない。atproto の OAuth を続行し、その結果だけを信頼する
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

/**
 * 自サイトのオリジン内のパスだけを許可する。文字列の比較では "/\t/evil.example" や
 * "/..//evil.example" のような細工を見逃すため、ブラウザと同じ方法で URL として解析する。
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

> [!TIP]
> Express や Fastify のように `req.url` が相対パスになるフレームワークでは、`` `${req.protocol}://${req.get('host')}${req.originalUrl}` `` のように絶対 URL を組み立てて渡してください。`parseCallback` はこれを `callbackUrl` と照合します。

### 方法 B: ブラウザからリダイレクトする

```typescript
import { AtPassport, setAtpstateCookie } from '@atpassport/client';

const { url, atpstate } = passport.generateAuthUrl({ returnTo: window.location.href });
setAtpstateCookie(atpstate); // __Host-atpstate、Secure、SameSite=Lax、Max-Age=600（https のみ）
window.location.href = url;
```

コールバックの検証は、`clearAtpstateCookie()` も含めて方法 A と同じくサーバーで行います。`clearAtpstateCookie()` は `setAtpstateCookie` が書いた cookie も削除します。削除しないと、同じ state が期限（10 分）まで有効なままになります。ブラウザから書く cookie には `HttpOnly` を付けられないため、可能なら方法 A を選んでください。

### atpstate の cookie ヘルパー

| 関数 | 実行場所 | 用途 |
| :--- | :--- | :--- |
| `serializeAtpstateCookie(atpstate, options?)` | サーバー | `Set-Cookie` の値を作る。既定は `__Host-atpstate=…; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax` |
| `readAtpstateCookie(cookieHeader, options?)` | サーバー | `Cookie` ヘッダーから state を読む。ない場合は `""` |
| `clearAtpstateCookie(options?)` | サーバー | cookie を削除する `Set-Cookie` の値を作る |
| `setAtpstateCookie(atpstate, options?)` | ブラウザ | `document.cookie` で書き込む（`HttpOnly` は付かない） |

`options` は `name`（既定 `"__Host-atpstate"`）、`path`（既定 `"/"`）、`domain`、`maxAge`（秒、既定 600）、`secure`、`httpOnly`（サーバーのみ）です。

- **`__Host-` を使う理由：** ブラウザは、`Secure` 付き・`Path=/`・`Domain` なしの場合にしか `__Host-` の cookie を受け付けません。そのため、サブドメインから cookie を置いたり上書きしたりできません（cookie tossing 対策）。本番では既定のまま使ってください。この規則に反するオプションを渡すと、ブラウザに黙って捨てられる代わりに `invalid_options` を投げます。
- **http でのローカル開発：** `__Host-` は https が必要です。`{ name: 'atpstate' }` を**すべての**ヘルパーに渡してください（サーバー側には `secure: false` も）。たとえば `NODE_ENV !== 'production'` のときだけ切り替えます。
- `SameSite` は常に `Lax` です。`Strict` にすると @passport から戻るときに cookie が送られません。

### キャンセルへの対応

このライブラリを使うと、@passport に「エラーのコールバックに対応している」ことが伝わり、@passport 側に **「キャンセルして（あなたのドメイン）に戻る」** ボタンが表示されます。押されるとコールバックに `?error=access_denied&atpstate=...` が届き、`parseCallback` は state を検証したうえで、code が `access_denied` の `AtPassportError` を投げます。ログイン画面に戻してください。

将来 @passport がほかの `error` を返した場合は `service_error` になります。`err.serviceError` には、値が単純なコード（`/^[a-z0-9_]{1,64}$/`）の場合だけ入ります。元の値が `err.message` に含まれることはありません。

### エラー処理

このライブラリが投げるエラーはすべて `AtPassportError` です。`error.message` はバージョン間で変わる可能性があるため、`error.code` で分岐してください。

| `code` | 発生条件 |
| :--- | :--- |
| `invalid_options` | `callbackUrl`・`baseUrl`・FedCM の `configURL` が `https:` の URL ではない（`http:` は localhost のみ可）、`lang` が未対応、`generateAddUrl` にハンドルでも DID でもない値を渡した、または cookie ヘルパーのオプションが不正 |
| `reserved_param` | `username`・`handle`・`did`・`pdsurl`・`atpstate`・`error` をカスタムパラメータに使用した |
| `missing_params` | `requiredParams` のパラメータが欠けている、または空 |
| `callback_mismatch` | コールバックのオリジンまたはパスが `callbackUrl` と一致しない |
| `missing_state` | URLに `atpstate` がない、または `expectedState` が空 |
| `state_mismatch` | `atpstate` が `expectedState` と一致しない（CSRFの可能性） |
| `access_denied` | ユーザーが @passport でキャンセルした |
| `service_error` | @passport がそのほかの `error` を返した（`err.serviceError` を参照） |
| `invalid_callback` | `parseCallback` に渡した URL が絶対URLではない、または `username`/`handle`・`did`・`pdsurl` が欠けている・規則に合わない（[基本パラメータ](#基本パラメータparsecallback-で自動取得されるもの) を参照） |
| `invalid_token` | FedCMの入力補助トークンを解析できない、またはその `username`・`did` が `parseCallback` と同じ規則に合わない |
| `crypto_unavailable` | Web Crypto API が利用できない |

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
import { AtPassport } from '@atpassport/client';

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
      document.cookie = `atpstate=${atpstate}; Path=/; Max-Age=600; SameSite=Lax; Secure`;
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

1.0 では、セキュリティの既定値を厳しくし、公開 API を確定させました。多くのアプリは手順 1〜4 と 9 だけで移行できます。要約は [CHANGELOG.md](./CHANGELOG.md) にもあります。

> [!NOTE]
> @passport のサービスは 0.2.x でも引き続き動作します。パッケージを更新するまで何も壊れないので、都合のよいタイミングで移行してください。

### 1. パッケージを更新する

```bash
npm install @atpassport/client@beta   # 1.0.0-beta.x
```

Node.js 20 以上が必要です。

### 2. `parseCallback` に保存済みの `atpstate` を必ず渡す（最重要）

0.2.x では、`expectedState` を省略したとき（cookie がなく `undefined`・`null` を渡したときも含む）、**CSRF の検証が黙って省略されていました**。1.0 では必須になり、値がなければ失敗します。

```diff
- const result = passport.parseCallback(req.url);
- const result = passport.parseCallback(req.url, getCookie(req, 'atpstate'));
+ const result = passport.parseCallback(req.url, getCookie(req, 'atpstate') ?? '');
```

`atpstate` を保存していなかった場合は、`generateAuthUrl()` / `generateAddUrl()` の直後に保存してください。新しい cookie ヘルパーを使えます（[atpstate の cookie ヘルパー](#atpstate-の-cookie-ヘルパー) を参照）。ヘルパーの cookie 名は既定で `__Host-atpstate`（https のみ）なので、自前の `atpstate` cookie と混ぜずに、保存と読み出しの両方でヘルパーを使ってください。

```diff
  const { url, atpstate } = passport.generateAuthUrl();
- document.cookie = `atpstate=${atpstate}; path=/; max-age=600; SameSite=Lax`;
+ setAtpstateCookie(atpstate);                 // ブラウザ
+ // または: 'Set-Cookie': serializeAtpstateCookie(atpstate)   （サーバー、HttpOnly）
```

```diff
- const result = passport.parseCallback(req.url, getCookie(req, 'atpstate'));
+ const result = passport.parseCallback(req, readAtpstateCookie(req.headers.get('cookie')));
```

cookie の期限切れや、別のブラウザでコールバックを開いた場合は `missing_state` になります。「ログインをやり直してもらう」扱いにしてください。

### 3. `requiredParams` を配列に変える

```diff
  const passport = new AtPassport({
    callbackUrl: 'https://myapp.com/callback',
-   requiredParams: { returnTo: 'string' },
+   requiredParams: ['returnTo'],
  });
```

指定したキーは TypeScript でも必須になります。`generateAuthUrl()` / `generateAddUrl()` はそのキーを含む `customParams` が必須になり、`result.customParams.returnTo` は `string` 型になります。

### 4. React のアイコンは `/ui` から読み込む

パッケージのルートは React を読み込まなくなりました。Node・エッジランタイム・React 以外のアプリでもそのまま使えます。

```diff
- import { AtPassport, AtPassportIcon, AtPassportUI } from '@atpassport/client';
+ import { AtPassport, AtPassportUI } from '@atpassport/client';
+ import { AtPassportIcon } from '@atpassport/client/ui';
```

`AtPassportUI`（文言と SVG 文字列）は引き続きルートから読み込めます。

### 5. エラー処理をメッセージからコードに切り替える

エラーはすべて、安定した `code` を持つ `AtPassportError` になりました。メッセージは今後のバージョンで変わる可能性があります。

```diff
  } catch (err) {
-   if (err instanceof Error && err.message.includes('CSRF')) {
+   if (err instanceof AtPassportError && err.code === 'state_mismatch') {
```

| 0.2.x のメッセージ（先頭） | 1.0 の `code` |
| :--- | :--- |
| `Missing required custom parameters` | `missing_params` |
| `Reserved callback parameters cannot be used` | `reserved_param` |
| `Callback URL origin mismatch` / `Callback URL pathname mismatch` | `callback_mismatch` |
| `Missing atpstate` | `missing_state` |
| `Invalid atpstate` | `state_mismatch` |
| `Invalid @passport handle assist token` | `invalid_token` |
| `Web Crypto API is required` | `crypto_unavailable` |
| *（新規）* `callbackUrl` が絶対 URL ではない | `invalid_options` |
| *（新規）* `username` / `did` / `pdsurl` がない、または不正な形式 | `invalid_callback` |

### 6. `null` を想定した処理を簡素化する

`parseCallback` は `username`（または `handle`）・`did`・`pdsurl` を検証し、欠けていたり形式が不正だったりすると `invalid_callback` を投げます。戻り値の型は `string | null` から `string` になり、`username`・`handle` は常に小文字です。

```diff
  const result = passport.parseCallback(req.url, expectedState);
- if (!result.username) throw new Error('no handle');
- await client.authorize(result.username.toLowerCase());
+ await client.authorize(result.username);
```

`pdsurl` は公開された `https:` の URL である必要があります。localhost 系（`localhost`・`127.0.0.0/8`・`[::1]`・`*.localhost`、`http:` も含む）は、`callbackUrl` 自体が localhost の場合（ローカル開発）だけ受け付けます。プライベート・リンクローカルなど公開されていない IP アドレスや、認証情報を含む URL は拒否します。

### 7. `generateAuthUrl` の `options.handle` を削除する

第 2 引数は @passport のサービス側で使われていなかったため、削除しました。

```diff
- passport.generateAuthUrl({ returnTo }, { handle: 'alice.bsky.social' });
+ passport.generateAuthUrl({ returnTo });
```

特定のハンドルを登録してもらいたい場合は、これまでどおり `generateAddUrl(handle, customParams)` を使ってください。

### 8. `callbackUrl` を https の絶対 URL にする

`new AtPassport()` は、`callbackUrl`（指定した場合は `baseUrl`・`fedcm.configURL` も）が `https:` の絶対 URL でないと `invalid_options` を投げるようになりました。`http:` は開発用に localhost の場合だけ受け付けます。`` `${window.location.origin}/callback` `` のようにオリジンから組み立ててください。開発サーバーに LAN の IP アドレスでアクセスしている場合は、https か `localhost` を使ってください。

### 9. `access_denied` に対応し、`error` をカスタムパラメータに使わない

@passport は 1.0 のクライアントに「キャンセルして戻る」ボタンを表示します。`access_denied` を受け取ったらログイン画面に戻してください（[キャンセルへの対応](#キャンセルへの対応) を参照）。対応しないと、キャンセルが未処理のエラーとして表に出ます。また `error` は予約済みのパラメータ名になったので、`error` という名前のカスタムパラメータは名前を変えてください。

### 変わらないもの

- `generateAddUrl(handle, customParams)`（`requiredParams` の型付け以外）
- FedCM の API：`requestHandleAssist`、`isHandleAssistSupported`、`parseHandleAssistToken`、`fillInputValue`、`fedcm` オプション
- `AtPassportUI` の文言とアイコン関連
- 成功時に @passport がコールバックに付けるパラメータ（`username`、`handle`、`did`、`pdsurl`、`atpstate`）

### チェックリスト

- [ ] `parseCallback` に必ず保存済みの `atpstate` を渡している（引数 1 つの呼び出しが残っていない）
- [ ] atproto の OAuth が終わる前に、`did` / `username` からセッションを作っていない
- [ ] サーバーから `pdsUrl` にアクセスしていない
- [ ] `returnTo` などのカスタムパラメータを検証してから使っている
- [ ] `requiredParams` が配列になっている
- [ ] `AtPassportIcon` を `@atpassport/client/ui` から読み込んでいる
- [ ] エラー処理で `error.message` ではなく `error.code` を見ている
- [ ] `generateAuthUrl(…, { handle })` の呼び出しが残っていない
- [ ] `callbackUrl`（指定した場合は `baseUrl` も）が `https:` の絶対 URL になっている（開発時は `http://localhost` も可）
- [ ] `access_denied` のときにログイン画面へ戻している
- [ ] `error` という名前のカスタムパラメータを使っていない
