---
title: "atpassportをatprotoアプリに実装する"
last_updated: "2026-12-31"
---

atpassportは、atprotoアプリ向けに「atpassport連携」と「ブラウザ拡張機能による入力アシスト」の2つのハンドル入力方法を提供します。atpassport連携には、アプリからatpassportへ遷移する通常のパターンと、atpassportの対応アプリ一覧からもアプリへ遷移できる双方向ログインのパターンがあります。

## 1. パターン1: アプリ→atpassport

アプリの「atpassportでログイン」ボタンからatpassportへ遷移し、選択されたハンドルをcallbackで受け取る基本的な連携です。

1. 各アプリは、「atpassportでログイン」ボタンをタップすると、callbackパラメータを指定しatpassportに遷移する
2. atpassportは、該当セッションに該当するハンドルを一覧表示し、ユーザーがハンドルをタップするとタップしたハンドルを1で指定したcallbackに付与してリダイレクトする
3. 各アプリは戻ったハンドルを利用してOAuth認証フローを開始する

連携開始の場所によってscopeが異なる場合などもカスタムパラメータでscopeを定義することで、実現することが可能です。

手順の2においてリダイレクションを直接を行う場合は、よりシームレスなログイン体験を提供することが出来るでしょう。

### 1-1. SDKを使う場合（@atpassport/client）

TypeScriptで書かれた公式のクライアントライブラリを提供しています。ブラウザ・Node.js・エッジランタイムで動作し、CSRF対策のstate、キャンセル時のコールバック、返された値の検証、FedCMと通常リダイレクトの切り替え、iframe内での実行拒否を扱います。

```bash
npm install @atpassport/client
```

#### ブラウザ（SPA）

ログイン開始には `start()`、コールバック処理には `resolveCallback()` を使います。`fedcm: true` を指定すると、対応ブラウザではFedCMのアカウント選択を試し、利用者が閉じた場合は `null` を返します。非対応ブラウザや回復可能なエラー時は、`fallbackUrl` がある場合はそのURLへ、なければ `generateAuthUrl()` と `setAtpstateCookie()` で通常のリダイレクトへ自動で切り替わります。

次のファイルは、初期化・ログインボタンのハンドラー・`/callback` 処理・エラーハンドリングまでを含む完全な例です。`startAtprotoOAuth()` はアプリ固有の atproto OAuth 開始処理に置き換えてください。

```typescript
import { AtPassport, AtPassportError } from '@atpassport/client';

// アプリ固有の処理: 既存の atproto OAuth 開始処理に置き換えてください。
async function startAtprotoOAuth(username: string): Promise<void> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  fedcm: true,
});

// ログインボタンのハンドラー
async function login(): Promise<void> {
  try {
    const result = await passport.start();
    // result が null の場合は FedCM の選択画面を閉じただけなので何もしない
    if (result) await startAtprotoOAuth(result.username);
  } catch (err) {
    if (err instanceof AtPassportError) {
      // embedded_context など。ログイン画面に汎用エラーを表示する
      console.error(`atpassport error: ${err.code}`, err.message);
      return;
    }
    throw err;
  }
}

// /callback ページの処理
async function callback(): Promise<void> {
  try {
    const result = passport.resolveCallback();
    await startAtprotoOAuth(result.username); // username はヒント。OAuth の結果だけを信頼する
  } catch (err) {
    if (err instanceof AtPassportError) {
      switch (err.code) {
        case 'access_denied':
          // atpassport で「キャンセル」が押された。ログイン画面へ戻す
          window.location.replace('/login');
          return;
        case 'missing_state':
        case 'state_mismatch':
          // state の欠落・不一致。ログインをやり直してもらう
          window.location.replace('/login?error=state');
          return;
        default:
          // callback_mismatch / invalid_callback / service_error などは汎用エラー
          window.location.replace('/login?error=service');
          return;
      }
    }
    throw err;
  }
}

// 配線例: ログインボタン（id="login-button"）と /callback ページ
document.querySelector('#login-button')?.addEventListener('click', () => {
  void login();
});
if (window.location.pathname === '/callback') {
  void callback();
}
```

- `start()` の戻り値は `{ username, did, token }` です。これらはハンドル選択を補助する情報であり、認証情報ではありません。セッション確立やAPIリクエストの認可に使わず、`username` をatproto OAuthの入力ヒントにしてください。`token` はBearerトークンやアクセストークンではありません。
- FedCMのclient IDはRPのOriginです。本番環境でFedCMを利用するには、[開発者ポータル](/developers/verify) でドメイン確認を完了してください。
- FedCMを使わずブラウザからサーバー側のログイン開始へフォールバックする場合は、`passport.start({ fallbackUrl: '/api/atpassport/login' })` を使います（`fallbackUrl` は同一オリジンのみ許可されます）。
- `requiredParams` を設定している場合は、`start({ customParams: { ... } })` のように `customParams` を指定します。
- ブラウザ向けヘルパー（`start()` / `resolveCallback()`）は、iframe内などの埋め込みコンテキストで `embedded_context` を投げます。`resolveCallback()` は `document` を必要とし、`currentUrl` でコールバックURLを上書きできます。
- atpassportの対応アプリ一覧からアプリへ遷移する双方向ログインも行う場合は、「2. パターン2: 双方向ログイン」を参照してください。

#### サーバー（Fetch API ハンドラー）

Next.js、Hono、Cloudflare WorkersなどのFetch API形式のハンドラーで利用できます。次のファイルは、ログイン開始・コールバック処理・エラー時のcookie削除までを含む完全な例です。`startAtprotoOAuth()` はアプリ固有の atproto OAuth 開始処理に置き換えてください。

```typescript
import { AtPassport, AtPassportError } from '@atpassport/client';

// アプリ固有の処理: 既存の atproto OAuth 認可URL生成に置き換えてください。
async function startAtprotoOAuth(username: string): Promise<URL> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

const passport = new AtPassport({
  callbackUrl: 'https://myapp.example/api/atpassport/callback',
  // 逆プロキシ構成で req.url が内部ホストになる場合は true にする
  // trustCallbackOrigin: true,
});

// GET /api/atpassport/login
export function login(): Response {
  return passport.createLoginRedirect();
}

// GET /api/atpassport/callback
export async function callback(req: Request): Promise<Response> {
  try {
    const { result, setCookie } = passport.handleCallbackRequest(req);
    const authUrl = await startAtprotoOAuth(result.username); // username はヒント。OAuth の結果だけを信頼する
    return new Response(null, {
      status: 303,
      headers: { Location: authUrl.toString(), 'Set-Cookie': setCookie },
    });
  } catch (err) {
    // エラー時も使い捨ての atpstate cookie を削除する
    const clearCookie = passport.clearAtpstateCookie();

    if (err instanceof AtPassportError) {
      if (err.code === 'access_denied') {
        return new Response(null, {
          status: 303,
          headers: { Location: '/login', 'Set-Cookie': clearCookie },
        });
      }
      if (err.code === 'missing_state' || err.code === 'state_mismatch') {
        return new Response(null, {
          status: 303,
          headers: { Location: '/login?error=state', 'Set-Cookie': clearCookie },
        });
      }

      const status =
        err.code === 'method_not_allowed' ? 405 :
        err.code === 'embedded_context' ? 403 :
        err.code === 'callback_mismatch' ||
        err.code === 'invalid_callback' ||
        err.code === 'reserved_param' ||
        err.code === 'missing_params' ? 400 :
        500;
      return new Response('Login error', {
        status,
        headers: { 'Set-Cookie': clearCookie },
      });
    }

    console.error('Failed to start atproto OAuth', err);
    return new Response('Login error', {
      status: 500,
      headers: { 'Set-Cookie': clearCookie },
    });
  }
}
```

- `createLoginRedirect(customParams?)` は `Location` と `HttpOnly` の `Set-Cookie` を含む `302` `Response` を生成し、`Cache-Control: no-store`、`X-Frame-Options: DENY`、`Content-Security-Policy: frame-ancestors 'none'` を付与します。
- `handleCallbackRequest(req)` は `GET` 用の同期コールバックハンドラーで、`{ result, setCookie }` を返します。`setCookie` は使い捨ての `atpstate` cookieを削除するための `Set-Cookie` 値です。非GETは `method_not_allowed`、埋め込みリクエストは `embedded_context` を投げます。
- エラー時にもcookieを削除する場合は、インスタンスのcookie設定に一致する `passport.clearAtpstateCookie()` を使います。
- クライアント側で `fedcm: true` を使い、非対応時にサーバー側のログイン開始へ移動する場合は、`createLoginRedirect()` を呼ぶURLを `start({ fallbackUrl: '/api/atpassport/login' })` に指定します。
- 逆プロキシ構成で `req.url` が `http://0.0.0.0:3000` のような内部ホストになる場合は、`new AtPassport({ ..., trustCallbackOrigin: true })` を指定します。`Host` / `X-Forwarded-Host` は信用せず、`req.url` の `pathname` と `search` を設定済みの `callbackUrl` のオリジンに載せ替えて `pathname` を厳密に検証します。

#### Reactログインボタン

次のコンポーネントは、`AtPassport` の初期化とエラーハンドリングを含む完全な例です。`startAtprotoOAuth()` はアプリ固有の atproto OAuth 開始処理に置き換えてください。`/callback` ページでは、1-1 のブラウザ（SPA）と同じように `passport.resolveCallback()` でコールバックを処理します。

```tsx
import { useEffect, useState } from 'react';
import { AtPassport } from '@atpassport/client';
import { AtPassportButton } from '@atpassport/client/ui';

// アプリ固有の処理: 既存の atproto OAuth 開始処理に置き換えてください。
async function startAtprotoOAuth(username: string): Promise<void> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

export function LoginWithAtPassportButton() {
  const [passport, setPassport] = useState<AtPassport | null>(null);

  // SSR でも window を参照しないよう、マウント後に生成する
  useEffect(() => {
    setPassport(
      new AtPassport({
        callbackUrl: `${window.location.origin}/callback`,
        fedcm: true,
      }),
    );
  }, []);

  if (!passport) return null;

  return (
    <AtPassportButton
      passport={passport}
      onSelect={(result) => startAtprotoOAuth(result.username)}
      onError={(error) => {
        console.error('atpassport login failed', error);
      }}
    />
  );
}
```

`<AtPassportButton />` は外部CSS不要のドロップインReactボタンです。パッケージのルート（`.`）と `./core` はReact非依存のままです。

#### SDK API一覧（パターン1）

- **`passport.start(options?)`**: FedCM有効時はネイティブ選択を優先し、利用者が閉じた場合は `null` を返します。非対応ブラウザや回復可能なエラー時は `fallbackUrl`（同一オリジンのみ許可）または `generateAuthUrl()` + `setAtpstateCookie()` で自動リダイレクトします。iframe内では `embedded_context` を投げます。
- **`passport.resolveCallback(options?)`**: ブラウザ向けの同期ヘルパーです。`atpstate` cookieの読み取り・削除と `parseCallback()` をまとめて行います。`currentUrl` でURLを上書き可能で、`document` が必要です。iframe内では `embedded_context` を投げます。
- **`passport.createLoginRedirect(customParams?)`**: `Location` と `HttpOnly` の `Set-Cookie` を含む `302` `Response` を生成します。
- **`passport.handleCallbackRequest(req)`**: サーバー向けの同期 `GET` コールバックハンドラーです（`{ result, setCookie }` を返します）。
- **`<AtPassportButton />`**（`@atpassport/client/ui`）: 外部CSS不要のドロップインReactボタンです。

双方向ログイン用の `startIfRequested()` / `createStartRedirectIfRequested()` は[2-2](#2-2-sdkを使う場合)を参照してください。

#### 共通の注意事項

- コールバックは**認証ではありません**。`did` や `username` からセッションを作らず、`pdsurl` にサーバーからアクセスしないでください。`username` はatproto OAuthの開始入力にだけ使い、OAuthが返した本人情報だけを信頼してください。
- HTMLを返すログイン開始・コールバックページにも `Content-Security-Policy: frame-ancestors 'none'` と `X-Frame-Options: DENY` を設定してください（既存CSPに統合します）。
- `callbackUrl` がplain HTTPのloopback（`http://localhost` / `http://127.0.0.1` / `http://[::1]`）の場合、Cookieオプションは自動的に `{ name: 'atpstate', secure: false }` がデフォルトになります。`https://localhost` を含むHTTPS URLでは `__Host-atpstate` と `Secure` が維持されます。
- その他のエラーコード（`missing_state` / `state_mismatch` / `callback_mismatch` / `invalid_callback` / `service_error` / `method_not_allowed` / `embedded_context` など）は `AtPassportError.code` で判別できます。エラーハンドラーでcookieを消す場合は `passport.clearAtpstateCookie()` を使ってください。
- 低レベルAPI（`generateAuthUrl()` / `parseCallback()` / `requestHandleAssist()` など）は引き続き利用できます。個別の挙動や移行手順は [README](https://github.com/usounds/atpassport/blob/main/packages/atpassport-client/README_ja.md) と [CHANGELOG](https://github.com/usounds/atpassport/blob/main/packages/atpassport-client/CHANGELOG.md) を参照してください。

### 1-2. SDKを使わない場合

SDKを使わず、Fetch APIの `Request` / `Response` だけで実装することもできます。以下はフレームワークに依存しない汎用例です。SDKが行っているstate検証、Cookie管理、入力検証、埋め込み拒否、リダイレクト応答のヘッダー付与は、すべてアプリ側で実装する必要があります。

#### 前提

- callback URLは `https:` が必須です。`http:` はローカル開発の `localhost` / `127.0.0.1` / `[::1]` / `*.localhost` のみ許可されます。
- 次のクエリパラメータ名はatpassportの予約語です。カスタムパラメータには使わず、callback URLに元から付いていた独自クエリはそのまま返されるため、検証してから使ってください。
  - `username` / `handle` / `did` / `pdsurl` / `atpstate` / `error` / `iss` / `login_hint` / `boarding_token`

#### ログイン開始

暗号学的な乱数で `atpstate` を生成し、Cookieに保存してからatpassportの認証ページへリダイレクトします。

- Cookie名は `__Host-atpstate`、`Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600` を推奨します。
- ローカル開発のplain HTTPでは、Cookie名を `atpstate` にして `Secure` を外します。
- `return_errors=1` を付けると、atpassport側で「キャンセルして戻る」が表示され、`error=access_denied` と `atpstate` がcallbackに返ります。
- リダイレクト応答には `Cache-Control: no-store`、`X-Frame-Options: DENY`、`Content-Security-Policy: frame-ancestors 'none'` を付けます。

`crypto.randomUUID()` が使えない環境では、`crypto.getRandomValues()` で十分な長さのランダム値を生成してください。

#### コールバックの処理

コールバックエンドポイントでは、次の順序で処理します。

1. **メソッド制限**: `GET` 以外は `405 Method Not Allowed` で拒否します。
2. **埋め込みコンテキストの拒否**: `Sec-Fetch-Dest` が `iframe` / `frame` / `fencedframe` / `embed` / `object` の場合は拒否します。ブラウザ側で開始ページやコールバックページを表示する場合も、`window.self !== window.top`（クロスオリジンの `SecurityError` を含む）を検出して拒否します。HTMLを返すページには `Content-Security-Policy: frame-ancestors 'none'` と `X-Frame-Options: DENY` を設定します。
3. **URLの一致確認**: リクエストURLの `origin` と `pathname` が登録済みcallback URLと完全一致するか確認します。逆プロキシ構成で `req.url` が `http://0.0.0.0:3000` などの内部ホストになる場合は、`Host` / `X-Forwarded-Host` を信用せず、`pathname` と `search` を設定済みcallback URLのオリジンに載せ替えて検証します。
4. **直接ログイン用パラメータの拒否（パターン1）**: callback URLに `iss` / `login_hint` / `boarding_token` のいずれかが含まれる場合は、通常のコールバックとして処理せず拒否します。双方向ログインに対応する場合は [2-3](#2-3-sdkを使わない場合) を参照してください。
5. **`atpstate` の検証**: URL一致の確認後、Cookieとクエリパラメータの両方から `atpstate` を取得し、一致しない場合は拒否します。Cookieは取得した直後（検証の成否を問わず）に削除し、単回利用にします。
6. **`error` の判定**: `atpstate` の検証後に判定します。`error=access_denied` はキャンセルなのでログイン画面へ戻します。それ以外のエラーは生の値を画面に表示せず、汎用エラーとして扱います。
7. **callbackパラメータの検証**: `username`（または `handle`）・`did`・`pdsurl` の存在と形式を検証し、不正なら拒否します。

次の検証規則はSDKの実装と同じものをアプリ側で実装してください。

- `username` / `handle`: atprotoハンドルとして妥当で、仕様外のTLD（`alt` / `arpa` / `example` / `internal` / `invalid` / `local` / `localhost` / `onion`）ではないこと。検証後は小文字化します。
- `did`: `did:plc:<...>` またはホスト形式の `did:web:<host>` のみ許可します。`did:web` のホストは `pdsurl` と同じ公開ホスト条件を満たし、ポートはローカル開発のloopbackのみ許可します。authority はホスト（と loopback のポート）だけに限り、パスセグメントや認証情報を含んではいけません。
- `pdsurl`: 認証情報を含まない公開の `https:` URLのみ許可します。プライベート・予約IPv4、IPv6リテラル、単一ラベルホスト、特殊用途TLDは拒否します。loopbackは `callbackUrl` 自体がloopbackの場合のみ許可します。値はユーザーが書き換えられるため、サーバーから取得せず、OAuthが解決したPDSを使ってください。

#### 完全な実装例（Fetch API ハンドラー）

次の1ファイルに、ログイン開始・コールバック処理・検証ヘルパー・エラー/キャンセル時の扱いまでをまとめています。`startAtprotoOAuth()` はアプリ固有の atproto OAuth 開始処理に置き換えてください。

```typescript
const ATPASSPORT_ORIGIN = 'https://atpassport.net';
const CALLBACK_URL = 'https://myapp.example/api/atpassport/callback';
const COOKIE_NAME = '__Host-atpstate';

// ローカル開発の plain HTTP では COOKIE_NAME を 'atpstate' にし、Secure 属性を外す
function atpstateCookie(value: string, maxAge = 600): string {
  return `${COOKIE_NAME}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Lax`;
}

function readCookie(header: string | null, name: string): string {
  if (!header) return '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(index + 1).trim().replace(/^"(.*)"$/, '$1'));
    } catch {
      return '';
    }
  }
  return '';
}

const EMBEDDED_DESTINATIONS = new Set(['iframe', 'frame', 'fencedframe', 'embed', 'object']);

// --- SDK と同じコールバック検証ルール ---
const HANDLE_SYNTAX = /^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;
const DISALLOWED_HANDLE_TLDS = new Set([
  'alt', 'arpa', 'example', 'internal', 'invalid', 'local', 'localhost', 'onion',
]);

function isValidHandle(value: string): boolean {
  if (!HANDLE_SYNTAX.test(value)) return false;
  const tld = value.slice(value.lastIndexOf('.') + 1).toLowerCase();
  return !DISALLOWED_HANDLE_TLDS.has(tld);
}

function isLoopbackHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === 'localhost' || h.endsWith('.localhost') || h === '[::1]' || /^127(\.\d{1,3}){3}$/.test(h);
}

function isNonPublicIpv4(host: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const [a, b, c] = [Number(match[1]), Number(match[2]), Number(match[3])];
  return a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && c === 0) ||
    (a === 198 && (b === 18 || b === 19));
}

const NON_PUBLIC_HOST_TLDS = new Set([
  'alt', 'arpa', 'internal', 'invalid', 'local', 'localhost', 'onion',
]);

function isAllowedHost(host: string, allowLoopback: boolean): boolean {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (isLoopbackHost(h)) return allowLoopback;
  if (h.startsWith('[')) return false; // IPv6 リテラルは許可しない
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return !isNonPublicIpv4(h);
  if (!h.includes('.')) return false; // 単一ラベルホストは許可しない
  return !NON_PUBLIC_HOST_TLDS.has(h.slice(h.lastIndexOf('.') + 1));
}

const DID_SYNTAX = /^did:[a-z]+:[a-zA-Z0-9._:%-]+$/;
const DID_PLC = /^did:plc:[a-zA-Z0-9._-]+$/;
const DID_WEB = /^did:web:([a-zA-Z0-9._%-]+)$/;

function isValidDid(value: string, allowLoopback: boolean): boolean {
  if (!DID_SYNTAX.test(value)) return false;
  if (DID_PLC.test(value)) return true;

  const web = DID_WEB.exec(value);
  if (!web) return false;
  let authority: string;
  try {
    authority = decodeURIComponent(web[1]);
  } catch {
    return false;
  }
  let url: URL;
  try {
    url = new URL(`https://${authority}`);
  } catch {
    return false;
  }
  // authority は host[:port] のみ。パスや認証情報を含むものは拒否する
  if (url.host.toLowerCase() !== authority.toLowerCase() || url.username || url.password) return false;
  if (url.port && !isLoopbackHost(url.hostname)) return false;
  return isAllowedHost(url.hostname, allowLoopback);
}

function isValidPdsUrl(value: string, allowLoopback: boolean): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  if (isLoopbackHost(url.hostname.replace(/\.$/, ''))) {
    return allowLoopback && (url.protocol === 'https:' || url.protocol === 'http:');
  }
  return url.protocol === 'https:' && isAllowedHost(url.hostname, false);
}

const CALLBACK_LOOPBACK = isLoopbackHost(new URL(CALLBACK_URL).hostname);

// アプリ固有の処理: 既存の atproto OAuth 開始処理に置き換えてください。
async function startAtprotoOAuth(username: string): Promise<URL> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

// GET /api/atpassport/login
export function login(): Response {
  const atpstate = `atpstate-${crypto.randomUUID()}`;
  const url = new URL(`${ATPASSPORT_ORIGIN}/authentication`);
  url.searchParams.set('callback', CALLBACK_URL);
  url.searchParams.set('atpstate', atpstate);
  url.searchParams.set('return_errors', '1');
  return new Response(null, {
    status: 302,
    headers: {
      Location: url.toString(),
      'Set-Cookie': atpstateCookie(atpstate),
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "frame-ancestors 'none'",
    },
  });
}

// GET /api/atpassport/callback
export async function callback(req: Request): Promise<Response> {
  if (req.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const dest = req.headers.get('sec-fetch-dest')?.trim().toLowerCase();
  if (dest && EMBEDDED_DESTINATIONS.has(dest)) {
    return new Response('Forbidden', { status: 403 });
  }

  const expected = new URL(CALLBACK_URL);
  const incoming = new URL(req.url);
  if (incoming.origin !== expected.origin || incoming.pathname !== expected.pathname) {
    return new Response('Bad Request', { status: 400 });
  }

  const clearCookie = atpstateCookie('', 0);

  // 通常のコールバックに直接ログイン用パラメータが混ざっていたら拒否する
  if (['iss', 'login_hint', 'boarding_token'].some((key) => incoming.searchParams.has(key))) {
    return new Response('Bad Request', {
      status: 400,
      headers: { 'Set-Cookie': clearCookie },
    });
  }

  const expectedState = readCookie(req.headers.get('cookie'), COOKIE_NAME);
  const state = incoming.searchParams.get('atpstate') ?? '';
  if (!expectedState || !state || state !== expectedState) {
    return new Response('Invalid state', {
      status: 400,
      headers: { 'Set-Cookie': clearCookie },
    });
  }

  const error = incoming.searchParams.get('error');
  if (error !== null) {
    const location = error === 'access_denied' ? '/login' : '/login?error=service';
    return new Response(null, {
      status: 303,
      headers: { Location: location, 'Set-Cookie': clearCookie },
    });
  }

  const rawUsername = incoming.searchParams.get('username') ?? incoming.searchParams.get('handle') ?? '';
  const did = incoming.searchParams.get('did') ?? '';
  const pdsUrl = incoming.searchParams.get('pdsurl') ?? '';
  if (
    !rawUsername ||
    !isValidHandle(rawUsername) ||
    !isValidDid(did, CALLBACK_LOOPBACK) ||
    !isValidPdsUrl(pdsUrl, CALLBACK_LOOPBACK)
  ) {
    return new Response('Invalid callback', {
      status: 400,
      headers: { 'Set-Cookie': clearCookie },
    });
  }
  const username = rawUsername.toLowerCase();

  try {
    const authUrl = await startAtprotoOAuth(username); // username はヒント。OAuth の結果だけを信頼する
    return new Response(null, {
      status: 303,
      headers: { Location: authUrl.toString(), 'Set-Cookie': clearCookie },
    });
  } catch {
    return new Response('Failed to start OAuth', {
      status: 500,
      headers: { 'Set-Cookie': clearCookie },
    });
  }
}
```

#### エラー時の扱い

- キャンセル（`error=access_denied`）: ログイン画面へ戻します。
- stateの欠落・不一致: ログインをやり直してもらいます。
- callback URLの不一致・不正なパラメータ: 汎用のエラー画面を表示し、詳細な理由は返さないようにします。
- atpassportからのサービスエラー: 生の `error` 値は表示せず、汎用エラーとして扱います。

双方向ログインにも対応する場合は、「2. パターン2: 双方向ログイン」を参照してください。

## 2. パターン2: 双方向ログイン

パターン1の連携に加えて、atpassportの対応アプリ一覧（`/directory`）からユーザーがアプリのログインを開始できるようにするパターンです。atpassportからアプリへのログイン開始は、OIDC（OpenID Connect）に準拠した `iss` / `login_hint` パラメータと、短命・1回限りの `boarding_token` で行います。

1. ユーザーが`/directory`でアプリを選ぶと、atpassportは登録済みのatpassport callback URLに `iss`・`login_hint`・`boarding_token` を付けて遷移する
2. アプリはそのリクエストをログイン開始として扱い、新しい `atpstate` を保存してatpassportの認証ページへ `login_hint` と `boarding_token` を付けてリダイレクトする。`iss` はatpassportへ転送しない
3. そのセッションでアプリの origin を初めて利用する場合、atpassportの認証ページに利用規約・プライバシーポリシーへのリンク（登録されている場合）を含む初回利用通知パネルがインライン表示される。ハンドルを選択または登録するとそのまま続行でき、別のモーダルでの確認はない。確認はサーバー側でセッション内のアプリ origin ごとに記録される
4. セッション内に一致するアカウントがあり、callback URLが登録済みログインURLと一致し、そのセッションでアプリの origin が確認済みで、`boarding_token` が有効な場合、atpassportはトークンを消費してハンドル選択を省略し、callbackへ自動でリダイレクトする
5. それ以外（トークンがない・不正・期限切れ・再利用、未確認の origin、一致するアカウントがない）場合は通常のハンドル選択画面に戻る。`login_hint` または `boarding_token` がある場合はエクスプレスパスの自動選択は無効になる

パターン1の実装に、callback先頭での開始パラメータ処理を追加する形になります。あわせて、開発者ポータルで直接ログインを有効にし、callback URLを登録してください（[2-4](#2-4-開発者ポータル設定)）。

### 2-1. 共通の注意事項

- `/directory` から遷移するときのパラメータは、OIDC準拠の `iss` と `login_hint` に加えて `boarding_token` です: `?iss=<atpassportのオリジン>&login_hint=<handle>&boarding_token=<token>`。`login_hint` はユーザーを特定するためのヒント、`boarding_token` はログイン開始用のトークンであり、認証結果ではありません。
- callback URLに `iss`・`login_hint`・`boarding_token` のいずれかがある場合は、通常のコールバック結果として扱わず、先に直接ログイン処理を行います。
- `iss` は1個だけで、設定したatpassportのオリジン（通常は `https://atpassport.net`）と完全一致する必要があります。`login_hint` は任意（最大1個、trim後が空でないこと、253文字以内）。`boarding_token` は任意（最大1個）で、`^[A-Za-z0-9_-]{43}$` に一致する必要があります。
- `username` / `handle` / `did` / `pdsurl` / `atpstate` / `error` との混在は拒否します。不正な場合は通常のcallbackへフォールバックせず、エラーとして扱います。
- callback URLの `origin` と `pathname` が登録済みURLと一致しない場合は拒否します。
- `boarding_token` は有効期限5分・1回限りのトークンで、atpassportのセッションUUID、登録済みcallback URL・ドメイン、対象DID・ハンドル・PDS URL、アプリoriginに紐づきます。利用にはatpassport側のセッションCookieが必要で、使用時にアトミックに消費されるため再利用できません。URLクエリに含まれるため、ログへ記録せず、`Referer` などから漏れないように扱い、未検証の入力として扱ってください。
- 同一セッションでアプリのoriginを初めて利用するときは、認証ページに初回利用通知パネルがインライン表示され、確認はサーバー側でアプリoriginごとに記録されます。同じoriginからの以降の開始ではスキップされます。

### 2-2. SDKを使う場合

ブラウザでは `startIfRequested()` を、サーバーでは `createStartRedirectIfRequested()` を、通常のコールバック処理より先に呼び出します。パターン1の `/callback` 処理を次の完全な例で置き換えることで、双方向ログインに対応できます。これらのヘルパーは `iss`・`login_hint`・`boarding_token` を検証し、`login_hint` と `boarding_token` の両方をatpassportの認証ページへ自動で引き継ぎます（atpassportに渡すcallback URLからは除去します）。独自実装でも両方を引き継ぐ必要があり、`boarding_token` を引き継がないと自動完了は行われず通常のハンドル選択になります。

#### ブラウザ（SPA）

`resolveCallback()` や `parseCallback()` より先に、`startIfRequested()` を呼び出します。次のファイルは、1-1 の `/callback` 処理を双方向ログイン対応に置き換えた完全な例です。`startAtprotoOAuth()` はアプリ固有の atproto OAuth 開始処理に置き換えてください。

```typescript
import { AtPassport, AtPassportError } from '@atpassport/client';

// アプリ固有の処理: 既存の atproto OAuth 開始処理に置き換えてください。
async function startAtprotoOAuth(username: string): Promise<void> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  fedcm: true,
});

// /callback ページの処理
async function callback(): Promise<void> {
  try {
    // 直接ログインの開始パラメータ（iss / login_hint）があれば先に処理する
    if (passport.startIfRequested()) return;

    const result = passport.resolveCallback();
    await startAtprotoOAuth(result.username); // username はヒント。OAuth の結果だけを信頼する
  } catch (err) {
    if (err instanceof AtPassportError) {
      switch (err.code) {
        case 'access_denied':
          // atpassport で「キャンセル」が押された。ログイン画面へ戻す
          window.location.replace('/login');
          return;
        case 'missing_state':
        case 'state_mismatch':
          // state の欠落・不一致。ログインをやり直してもらう
          window.location.replace('/login?error=state');
          return;
        default:
          // callback_mismatch / invalid_callback / service_error などは汎用エラー
          window.location.replace('/login?error=service');
          return;
      }
    }
    throw err;
  }
}

if (window.location.pathname === '/callback') {
  void callback();
}
```

- 開始パラメータがなければ `false` を返すので、そのまま通常のコールバック処理へ進みます。
- `startIfRequested()` は `window.location.replace` でatpassportへリダイレクトするため、`true` が返った場合は後続の処理を行いません。
- `requiredParams` を設定している場合は、`startIfRequested({ customParams: { ... } })` のように `customParams` を指定します。
- `fallbackUrl` を指定すると、`startIfRequested()` は `atpstate` を保存せず、`iss`・`login_hint`・`boarding_token` を付けた同一オリジンのURLへ `window.location.replace` で遷移します。フォールバック先でサーバー側のログイン開始を行う場合は、SPA の `/callback` と混在させず、直接ログインからコールバックまでをサーバー側で一貫して処理してください（開発者ポータルに登録する atpassport callback URL とサーバーの `callbackUrl` を一致させ、`createStartRedirectIfRequested()` と `handleCallbackRequest()` を同じルートで使います）。
- `startIfRequested()` はiframe内などの埋め込みコンテキストで `embedded_context` を投げます。

#### サーバー（Fetch API ハンドラー）

`handleCallbackRequest()` より先に `createStartRedirectIfRequested()` を呼び出します。次のファイルは、1-1 のサーバー実装を双方向ログイン対応に置き換えた完全な例です。`startAtprotoOAuth()` はアプリ固有の atproto OAuth 開始処理に置き換えてください。

```typescript
import { AtPassport, AtPassportError } from '@atpassport/client';

// アプリ固有の処理: 既存の atproto OAuth 認可URL生成に置き換えてください。
async function startAtprotoOAuth(username: string): Promise<URL> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

const passport = new AtPassport({
  callbackUrl: 'https://myapp.example/api/atpassport/callback',
  // 逆プロキシ構成で req.url が内部ホストになる場合は true にする
  // trustCallbackOrigin: true,
});

// GET /api/atpassport/login
export function login(): Response {
  return passport.createLoginRedirect();
}

// GET /api/atpassport/callback
export async function callback(req: Request): Promise<Response> {
  try {
    // 直接ログインの開始パラメータ（iss / login_hint / boarding_token）があれば先に処理する
    const redirect = passport.createStartRedirectIfRequested(req);
    if (redirect) return redirect;

    const { result, setCookie } = passport.handleCallbackRequest(req);
    const authUrl = await startAtprotoOAuth(result.username); // username はヒント。OAuth の結果だけを信頼する
    return new Response(null, {
      status: 303,
      headers: { Location: authUrl.toString(), 'Set-Cookie': setCookie },
    });
  } catch (err) {
    // エラー時も使い捨ての atpstate cookie を削除する
    const clearCookie = passport.clearAtpstateCookie();

    if (err instanceof AtPassportError) {
      if (err.code === 'access_denied') {
        return new Response(null, {
          status: 303,
          headers: { Location: '/login', 'Set-Cookie': clearCookie },
        });
      }
      if (err.code === 'missing_state' || err.code === 'state_mismatch') {
        return new Response(null, {
          status: 303,
          headers: { Location: '/login?error=state', 'Set-Cookie': clearCookie },
        });
      }

      const status =
        err.code === 'method_not_allowed' ? 405 :
        err.code === 'embedded_context' ? 403 :
        err.code === 'callback_mismatch' ||
        err.code === 'invalid_callback' ||
        err.code === 'reserved_param' ||
        err.code === 'missing_params' ? 400 :
        500;
      return new Response('Login error', {
        status,
        headers: { 'Set-Cookie': clearCookie },
      });
    }

    console.error('Failed to start atproto OAuth', err);
    return new Response('Login error', {
      status: 500,
      headers: { 'Set-Cookie': clearCookie },
    });
  }
}
```

- `createStartRedirectIfRequested(req, customParams?)` は、有効な `iss`（任意の `login_hint` / `boarding_token` を含み、atpassportの認証ページへ引き継ぎます）を含むGETリクエストで直接ログイン用の `302` `Response` を返します。開始パラメータがない場合は `null` を返すので、通常のコールバック処理へ進みます。
- `requiredParams` を設定している場合は、`createStartRedirectIfRequested(req, { ... })` のように `customParams` を指定します。
- 非GETは `method_not_allowed`、埋め込みリクエストは `embedded_context`、不正な `iss` や他パラメータとの混在は `invalid_callback`、オリジン・パスの不一致は `callback_mismatch` になります。

#### 直接ログイン用APIの詳細

- **`passport.startIfRequested(options?)`**: ブラウザの `/callback` 先頭で呼び出します。URLに設定済みの発行元と完全一致する `iss` があるときに新しい `atpstate` を保存してatpassportへリダイレクトし、`true` を返します。`login_hint` と `boarding_token` は任意で最大1個ずつ、`boarding_token` は `[A-Za-z0-9_-]{43}` に一致する必要があります。どちらもatpassportの認証ページへ引き継ぎ、callback URLからは除去します。不正・重複した `iss` / `login_hint` / `boarding_token` や、`username` / `handle` / `did` / `pdsurl` / `atpstate` / `error` との混在は `invalid_callback`、オリジン・パスの不一致は `callback_mismatch` になります。`fallbackUrl` を指定した場合は `atpstate` を保存せず、`iss` / `login_hint` / `boarding_token` を付けた同一オリジンのURLへ置き換えます。フォールバック先でサーバー側のログイン開始を行う場合は、SPA のコールバックと混在させず、サーバー側の同じ callback ルートで直接ログインからコールバックまで処理します。
- **`passport.createStartRedirectIfRequested(req, customParams?)`**: サーバーの `/callback` 先頭で呼び出します。有効な `iss`（任意の `login_hint` / `boarding_token` を含む）を含むGETリクエストで `302` `Response` を返し、どちらもatpassportの認証ページへ引き継ぎます。開始パラメータがない場合は `null` を返します。非GETは `method_not_allowed`、埋め込みリクエストは `embedded_context`、不正な `iss` / `login_hint` / `boarding_token` や他パラメータとの混在は `invalid_callback`、オリジン・パスの不一致は `callback_mismatch` になります。

### 2-3. SDKを使わない場合

パターン1のコールバック処理（[1-2](#1-2-sdkを使わない場合)）のURL検証の後、通常のコールバック処理の前に、直接ログイン処理を追加します。条件を満たす場合は新しい `atpstate` を発行してCookieに保存し、`callback` / `atpstate` / `return_errors=1` と受け取った `login_hint`・`boarding_token` を付けてatpassportの認証ページへリダイレクトします。`iss` はatpassportへ転送しません。

次のコードは、1-2 の「完全な実装例」の `callback()` を置き換える完全版です（定数とヘルパーは1-2のファイルのものをそのまま使います）。`boarding_token` の形式・個数検証はSDKの `_classifyStartRequest` に合わせています。

```typescript
// GET /api/atpassport/callback
// 1-2 の「完全な実装例」の callback() をこの関数で置き換えます。
export async function callback(req: Request): Promise<Response> {
  if (req.method !== 'GET') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const dest = req.headers.get('sec-fetch-dest')?.trim().toLowerCase();
  if (dest && EMBEDDED_DESTINATIONS.has(dest)) {
    return new Response('Forbidden', { status: 403 });
  }

  const expected = new URL(CALLBACK_URL);
  const incoming = new URL(req.url);
  if (incoming.origin !== expected.origin || incoming.pathname !== expected.pathname) {
    return new Response('Bad Request', { status: 400 });
  }

  // 直接ログイン（双方向ログイン）: iss または login_hint がある場合は通常のコールバックより先に処理する
  if (incoming.searchParams.has('iss') || incoming.searchParams.has('login_hint')) {
    const issuers = incoming.searchParams.getAll('iss');
    const hints = incoming.searchParams.getAll('login_hint');
    const boardingTokens = incoming.searchParams.getAll('boarding_token');
    const mixed = ['username', 'handle', 'did', 'pdsurl', 'atpstate', 'error']
      .some((key) => incoming.searchParams.has(key));
    if (
      issuers.length !== 1 || issuers[0] !== ATPASSPORT_ORIGIN ||
      hints.length > 1 || (hints.length === 1 && (!hints[0].trim() || hints[0].length > 253)) ||
      boardingTokens.length > 1 ||
      (boardingTokens.length === 1 && !/^[A-Za-z0-9_-]{43}$/.test(boardingTokens[0])) ||
      mixed
    ) {
      return new Response('Bad Request', { status: 400 });
    }

    const atpstate = `atpstate-${crypto.randomUUID()}`;
    const authUrl = new URL(`${ATPASSPORT_ORIGIN}/authentication`);
    authUrl.searchParams.set('callback', CALLBACK_URL);
    authUrl.searchParams.set('atpstate', atpstate);
    authUrl.searchParams.set('return_errors', '1');
    if (hints.length === 1) authUrl.searchParams.set('login_hint', hints[0]);
    if (boardingTokens.length === 1) authUrl.searchParams.set('boarding_token', boardingTokens[0]);
    return new Response(null, {
      status: 302,
      headers: {
        Location: authUrl.toString(),
        'Set-Cookie': atpstateCookie(atpstate),
        'Cache-Control': 'no-store',
        'X-Frame-Options': 'DENY',
        'Content-Security-Policy': "frame-ancestors 'none'",
      },
    });
  }

  const clearCookie = atpstateCookie('', 0);

  // 通常のコールバックに直接ログイン用パラメータが混ざっていたら拒否する（boarding_token 単独も含む）
  if (['iss', 'login_hint', 'boarding_token'].some((key) => incoming.searchParams.has(key))) {
    return new Response('Bad Request', {
      status: 400,
      headers: { 'Set-Cookie': clearCookie },
    });
  }

  const expectedState = readCookie(req.headers.get('cookie'), COOKIE_NAME);
  const state = incoming.searchParams.get('atpstate') ?? '';
  if (!expectedState || !state || state !== expectedState) {
    return new Response('Invalid state', {
      status: 400,
      headers: { 'Set-Cookie': clearCookie },
    });
  }

  const error = incoming.searchParams.get('error');
  if (error !== null) {
    const location = error === 'access_denied' ? '/login' : '/login?error=service';
    return new Response(null, {
      status: 303,
      headers: { Location: location, 'Set-Cookie': clearCookie },
    });
  }

  const rawUsername = incoming.searchParams.get('username') ?? incoming.searchParams.get('handle') ?? '';
  const did = incoming.searchParams.get('did') ?? '';
  const pdsUrl = incoming.searchParams.get('pdsurl') ?? '';
  if (
    !rawUsername ||
    !isValidHandle(rawUsername) ||
    !isValidDid(did, CALLBACK_LOOPBACK) ||
    !isValidPdsUrl(pdsUrl, CALLBACK_LOOPBACK)
  ) {
    return new Response('Invalid callback', {
      status: 400,
      headers: { 'Set-Cookie': clearCookie },
    });
  }
  const username = rawUsername.toLowerCase();

  try {
    const authUrl = await startAtprotoOAuth(username); // username はヒント。OAuth の結果だけを信頼する
    return new Response(null, {
      status: 303,
      headers: { Location: authUrl.toString(), 'Set-Cookie': clearCookie },
    });
  } catch {
    return new Response('Failed to start OAuth', {
      status: 500,
      headers: { 'Set-Cookie': clearCookie },
    });
  }
}
```

- `iss` は1個だけで、`ATPASSPORT_ORIGIN`（通常は `https://atpassport.net`）と完全一致する必要があります。
- `login_hint` は任意で0個または1個です。空文字・空白のみ・253文字を超える値は拒否します。
- `boarding_token` は任意で0個または1個です。`^[A-Za-z0-9_-]{43}$` に一致しない値は拒否します。`login_hint` とあわせてatpassportの認証ページへ引き継いでください。引き継がない場合、自動完了は行われず通常のハンドル選択になります。
- SDKと同様に、ログイン開始は `iss` または `login_hint` がある場合に判定します。`boarding_token` だけでは直接ログインを開始せず、通常のコールバック検証では予約パラメータ（`boarding_token` を含む）を拒否してください。
- `username` / `handle` / `did` / `pdsurl` / `atpstate` / `error` との混在は拒否します。
- callback URLは開発者ポータルで登録したURLとオリジン・パスが一致している必要があります（[2-4](#2-4-開発者ポータル設定)）。

### 2-4. 開発者ポータル設定

開発者ポータルのドメイン設定から、双方向ログインと対応アプリ一覧の表示に関する項目を設定できます。

- **直接ログイン**: 「直接ログインを有効にする」をオンにし、atpassport callback URLを登録します。既存のコールバックURL（`startIfRequested()` / `createStartRedirectIfRequested()` を先頭で呼び出すURL）または既存のログイン開始URLを指定します。登録できるURLのホストは、検証方法にかかわらず登録ドメインまたはそのサブドメインに限られます（ファイル検証・DNS TXT検証でもサブドメインを指定できます）。遷移時に `iss`・`login_hint`・1回限りの `boarding_token` が自動付与されます。コールバック実装では `login_hint` と `boarding_token` の両方をatpassportの認証ページへ引き継ぐ必要があります。有効なトークン・セッション内の一致アカウント・確認済みのアプリoriginが揃っていれば自動で直接ログインが完了し、それ以外は通常のハンドル選択画面に戻ります（`login_hint` または `boarding_token` がある場合はエクスプレスパスの自動選択は無効です）。アプリoriginの初回利用時は初回利用通知パネルがインライン表示され、確認はサーバー側でセッション内のアプリoriginごとに記録されます。
- **OAuth `client_id` URL**: IPピニング付きでOAuth client metadata JSONを取得し、`client_name` / `client_uri` / `policy_uri` / `tos_uri` を同期します（`logo_uri` は無視します）。`metadata.client_id` が入力URLと一致することも検証します。既存または指定の `oauthClientId` がある間は、プライバシーポリシー・利用規約URLを含む同期項目を手動で上書きできません（同期または解除操作で更新します）。
- **外部アプリ情報の取得**: `at-store` / `TOKIMEKIアプリ` の公式 API（スクレイピング不使用）から説明文・アイコン・多言語情報・カテゴリを自動取得・キャッシュします。
- **利用規約・プライバシーポリシーの同意管理**: atpassportの認証画面および対応アプリ一覧では登録された利用規約・プライバシーポリシーへのリンクを表示しますが、法的な同意の取得・証跡の記録・規約改定時の再同意管理は各アプリ側で行ってください。

ホスト条件は登録するURLの種類によって異なります。直接ログインのatpassport callback URLと、`oauthClientId`（OAuth `client_id` URL）は、検証方法にかかわらず登録ドメインまたはそのサブドメインを許可します。一方、OAuthメタデータ内の `client_uri` / `policy_uri` / `tos_uri`、手動で登録するプライバシーポリシー・利用規約URL、AT Store / TOKIMEKIアプリの外部URLは、ハンドル検証（`oauth`）ではサブドメインを許可しますが、ファイル検証・DNS TXT検証では登録したホストと完全一致するホストに限られます。

> エンドユーザーがatpassport経由で認証フローを進める際、そのドメインがatpassportに登録されていない場合は、ドメインの所有権が確認されていない旨の警告が表示されます。安心して利用していただくために、[開発者ポータル](/developers/verify) からドメインの登録を行うことをお勧めします。
> 場合によっては、運営者が登録された情報を却下する場合があります。

## 3. 拡張機能による入力アシスト

Webアプリケーションのログインフォームなどで、ハンドル入力フィールド（`<input>`）に以下の属性を設定することを推奨します。

- **`name="handle"`** (最も推奨): 拡張機能が最も確実にフィールドを特定できます。
- **`id="handle"`**: 何らかの理由で `name="handle"` が動作しない場合の代替手段として利用できます。

これらを設定することで、atpassport拡張機能がフィールドを自動的に認識し、利用者が拡張機能からハンドルを選択した際に、React等の高度なフレームワークを使用しているサイトでも確実に値が反映されるようになります。

## よくある質問

### atpassportはatprotoアプリに何を追加しますか？

atpassportは、ユーザーが登録済みハンドルを選択し、そのハンドル、DID、PDS URLをcallbackに返すことで、アプリ側のOAuthフロー開始を補助します。

### @atpassport/clientライブラリは必須ですか？

必須ではありません。TypeScriptクライアントライブラリの利用を推奨しますが、atpassportの認証エンドポイントへの直接リダイレクトでも同じ流れを実装できます（「1-2. SDKを使わない場合」を参照）。

### アプリのホスト確認

開発者ポータルの新規アプリ登録で、ハンドル、ファイル、DNS TXTのいずれかを選択できます。DNS TXTの場合は、確認するホストが `app.example.com` なら `_atpassport.app.example.com` にTXTレコード `"did=did:plc:..."` を設定します。ファイル検証の場合は、確認するホストが `app.example.com` なら `https://app.example.com/.well-known/atpassport` にテキストファイルを配置し、内容を `atpassport-verification: <DID>`（例: `atpassport-verification: did:plc:...`）にします。値にはポータルが表示するDIDを使用してください。DNS・ファイル検証は登録したホストにのみ適用されます。

### なぜドメイン確認が必要ですか？

ドメイン確認を行うと、atpassport認証時の未確認ドメイン警告を避けられ、ユーザーに継続前の信頼シグナルを示せます。

実際の挙動を確認できる[サンプルアプリケーション](/example)を用意しています。カスタムパラメータの受け渡し、キャンセル、コールバックの挙動をテストできます。
