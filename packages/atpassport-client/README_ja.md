# @atpassport/client

[@passport](https://atpassport.net) は、atproto エコシステム向けの各アプリケーションでハンドル入力を不要とするためのサービスです。
このクライアントライブラリを使うことで、あなたのWebアプリに、@passport を利用した「ハンドル入力のアシスト機能」を組み込むことができます。

*For the English documentation, please see [README.md](./README.md).*

## 特徴
- React非依存のコア（`@atpassport/client` は Node・エッジランタイム・ブラウザで動作。Reactアイコンは `@atpassport/client/ui` から）
- 型付きエラー（機械判定用の `code` を持つ `AtPassportError`）
- OAuthライクなセキュアな連携フロー（CSRF対策のための `atpstate` 対応）
- 複数のカスタムパラメータの引き回し（コールバックに付与したパラメータが自動で返却されます）

## インストール

```bash
npm install @atpassport/client
# or
pnpm add @atpassport/client
```

## 使い方

```typescript
import { AtPassport, AtPassportError } from '@atpassport/client';

// 1. クライアントの初期化
const passport = new AtPassport({
  callbackUrl: 'https://myapp.com/api/atpassport/callback', // 必須: 認証後に戻ってくるURL
  lang: 'ja', // 任意: 'en', 'ja', 'pt', 'de', 'fr', 'es'
  requiredParams: ['returnTo'] // 任意: 必須カスタムパラメータ名
});

// 2. 認証URLの生成と atpstate (CSRF対策用) の取得
// requiredParamsで定義したパラメータは、型チェックと実行時の両方で必須となります
const { url, atpstate } = passport.generateAuthUrl({
  returnTo: window.location.href
});

// 3. セキュリティのため、発行された atpstate をクッキー等に保存します
document.cookie = `atpstate=${atpstate}; Path=/; Max-Age=600; SameSite=Lax; Secure`;

// 4. @passport のハンドル選択画面へリダイレクト
window.location.href = url;
```

```typescript
// コールバック先 (Next.js の API Route 例（https://myapp.com/api/atpassport/callback）) でのパラメータ受け取り

export async function GET(req: Request) {
  const url = new URL(req.url);
  const expectedState = getCookie(req, 'atpstate') ?? ''; // クッキーから保存済みステートを取得

  try {
    // expectedState は必須です。空の場合は code 'missing_state' で失敗します。
    const result = passport.parseCallback(req.url, expectedState);
    
    console.log('ハンドル:', result.handle);
    console.log('カスタムパラメータ:', result.customParams.returnTo);
    
    // OAuth フローの継続...（各OAuthライブラリのauthorizeを受け取ったresult.handleで継続する）
    const authUrl = await client.authorize(result.handle);

  } catch (err) {
    if (err instanceof AtPassportError) {
      // err.code: 'callback_mismatch' | 'missing_state' | 'state_mismatch'
      //         | 'invalid_callback' | 'missing_params' | ...
      console.error('ログイン処理に失敗しました:', err.code, err.message);
    }
  }
}
```

### エラー処理

このライブラリが投げるエラーはすべて `AtPassportError` です。`error.message` はバージョン間で変わる可能性があるため、`error.code` で分岐してください。

| `code` | 発生条件 |
| :--- | :--- |
| `invalid_options` | `callbackUrl` が絶対URLではない |
| `reserved_param` | `username`・`handle`・`did`・`pdsurl`・`atpstate` をカスタムパラメータに使用した |
| `missing_params` | `requiredParams` のパラメータが欠けている、または空 |
| `callback_mismatch` | コールバックのオリジンまたはパスが `callbackUrl` と一致しない |
| `missing_state` | URLに `atpstate` がない、または `expectedState` が空 |
| `state_mismatch` | `atpstate` が `expectedState` と一致しない（CSRFの可能性） |
| `invalid_callback` | `username`/`handle`・`did`・`pdsurl` が欠けている、または不正な形式 |
| `invalid_token` | FedCMの入力補助トークンを解析できない |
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
- **`handle`**: `username` と同じ値。`parseCallback()` の戻り値にも含まれます。
- **`username`**: 認証されたユーザーの Bluesky / atproto ハンドル名・ユーザー名（例: `alice.bsky.social`）
- **`did`**: ユーザーの分散型識別子（DID）。（例: `did:plc:xxxxxxxx`。ハンドルの解決やPDSとの通信に利用します）
- **`pdsurl`**: ユーザーのデータが保存されている PDS (Personal Data Server) のエンドポイント URL。
- **`atpstate`**: `generateAuthUrl()` で自動生成された CSRF 防止用のステート文字列。リクエスト元の検証に用います。

※ `@atpassport/client` を使った標準の `generateAuthUrl` → `parseCallback` フローでは、@passport は安全に `&username=...` のように標準的なクエリパラメータとして追記する形を採っているため、`parseCallback()` を使うことで、全ての情報を簡単に受け取ることができます。
