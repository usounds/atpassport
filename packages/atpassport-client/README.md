# @atpassport/client

[@passport](https://atpassport.net) is a service designed to eliminate the need for handle entry across applications in the atproto ecosystem.
Using this client library, you can integrate a @passport-powered "handle input assist feature" into your web applications.

*For the Japanese documentation, please see [README_ja.md](./README_ja.md).*

## Features
- **React-free core** (`@atpassport/client` works in Node, edge runtimes, and browsers; the React icon lives in `@atpassport/client/ui`)
- **Typed errors** (`AtPassportError` with a machine-readable `code`)
- **atpstate cookie helpers** for server (`HttpOnly`) and browser
- **Cancel handling** (`access_denied` when the user cancels on @passport)
- **OAuth-like secure integration flow** (Built-in CSRF protection via `atpstate`)
- **Custom parameter passthrough** (Query parameters attached to the callback URL are automatically returned)

## Installation

```bash
npm install @atpassport/client
# or
pnpm add @atpassport/client
```

Upgrading from 0.2.x? See [Migrating from 0.2.x to 1.0](#migrating-from-02x-to-10).

## Usage

The flow has two steps: send the user to @passport, then verify the callback. Store `atpstate` between them so the callback can be checked against CSRF.

> [!WARNING]
> **The callback is not authentication.** `username`, `did`, `pdsurl`, and your custom parameters arrive as URL parameters that the user can edit. `atpstate` only proves the callback belongs to this browser's login attempt.
> - Use `username` only as the input to atproto OAuth, and trust only the identity OAuth returns. **Never create a session from `did` or `username`.**
> - **Never fetch `pdsUrl` from your server** (SSRF). Use the PDS that OAuth resolves.
> - **Validate custom parameters** before using them, e.g. allow only same-site relative paths for `returnTo` (open redirect).

### Option A: redirect from the server (recommended)

The state is stored in an `HttpOnly` cookie that scripts cannot read. Example with Fetch-style handlers (Next.js Route Handlers, Hono, Remix, Cloudflare Workers, ...):

```typescript
import {
  AtPassport,
  AtPassportError,
  serializeAtpstateCookie,
  readAtpstateCookie,
  clearAtpstateCookie,
} from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: 'https://myapp.com/api/atpassport/callback', // Required: absolute URL to come back to
  lang: 'en',                  // Optional: 'en', 'ja', 'pt', 'de', 'fr', 'es'
  requiredParams: ['returnTo'], // Optional: custom parameters that must round-trip
});

// GET /api/atpassport/login
export async function login(req: Request) {
  // 'returnTo' is required at compile time and at runtime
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
  const headers = new Headers({ 'Set-Cookie': clearAtpstateCookie() }); // a state is single-use
  try {
    // Accepts the Request itself; the stored state is required ("" fails closed).
    const result = passport.parseCallback(req, readAtpstateCookie(req.headers.get('cookie')));

    // Custom params are user-editable: never redirect to them unchecked
    const returnTo = safeReturnTo(result.customParams.returnTo);

    // `username` is only a hint. Continue with atproto OAuth and trust its result.
    const authUrl = await oauthClient.authorize(result.username, { state: returnTo });
    headers.set('Location', authUrl.toString());
    return new Response(null, { status: 302, headers });
  } catch (err) {
    if (err instanceof AtPassportError && err.code === 'access_denied') {
      headers.set('Location', '/login'); // the user pressed "Cancel" on @passport
      return new Response(null, { status: 302, headers });
    }
    throw err;
  }
}

/**
 * Allows only paths on your own origin. Parses the value like a browser would,
 * because string checks miss tricks such as "/\t/evil.example" or "/..//evil.example".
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
> If your framework gives you a relative `req.url` (Express, Fastify), pass the absolute URL instead, e.g. `` `${req.protocol}://${req.get('host')}${req.originalUrl}` ``. `parseCallback` checks it against `callbackUrl`.

### Option B: redirect from the browser

```typescript
import { AtPassport, setAtpstateCookie } from '@atpassport/client';

const { url, atpstate } = passport.generateAuthUrl({ returnTo: window.location.href });
setAtpstateCookie(atpstate); // __Host-atpstate; Secure; SameSite=Lax; Max-Age=600 (https only)
window.location.href = url;
```

Verify the callback on the server exactly as in Option A, including `clearAtpstateCookie()`, which also deletes cookies written by `setAtpstateCookie`. Without it, the same state stays valid until it expires (10 minutes). Cookies set from the browser cannot be `HttpOnly`, so prefer Option A when you can.

### atpstate cookie helpers

| Function | Runs on | Purpose |
| :--- | :--- | :--- |
| `serializeAtpstateCookie(atpstate, options?)` | server | `Set-Cookie` value. Defaults: `__Host-atpstate=…; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax` |
| `readAtpstateCookie(cookieHeader, options?)` | server | Reads the state from a `Cookie` header. Returns `""` when absent |
| `clearAtpstateCookie(options?)` | server | `Set-Cookie` value that deletes the cookie |
| `setAtpstateCookie(atpstate, options?)` | browser | Writes the cookie via `document.cookie` (never `HttpOnly`) |

`options`: `name` (default `"__Host-atpstate"`), `path` (default `"/"`), `domain`, `maxAge` (seconds, default 600), `secure`, and `httpOnly` (server only).

- **Why `__Host-`:** browsers accept a `__Host-` cookie only if it is `Secure`, has `Path=/`, and has no `Domain`. A sibling subdomain therefore cannot plant or overwrite it (cookie tossing). Keep the default in production. The helpers throw `invalid_options` for options that would break these rules, instead of letting the browser drop the cookie silently.
- **Plain-http local development:** `__Host-` needs https, so pass `{ name: 'atpstate' }` to *every* helper (and `secure: false` to the server ones), e.g. only when `NODE_ENV !== 'production'`.
- `SameSite` is always `Lax`, because `Strict` would drop the cookie on the redirect back from @passport.

### Handling cancel

Clients using this library tell @passport that they understand error callbacks, so @passport shows a **"Cancel and return to {your domain}"** button. When the user presses it, your callback receives `?error=access_denied&atpstate=...`, and `parseCallback` throws `AtPassportError` with code `access_denied` (after verifying the state). Send the user back to your login page.

Other `error` values, if @passport ever sends them, throw `service_error`. `err.serviceError` holds the value only if it is a plain code (`/^[a-z0-9_]{1,64}$/`); the raw value never appears in `err.message`.

### Error handling

Every error thrown by this library is an `AtPassportError`. Branch on `error.code` rather than `error.message`; messages may change between versions.

| `code` | When |
| :--- | :--- |
| `invalid_options` | `callbackUrl`, `baseUrl`, or a FedCM `configURL` is not an `https:` URL (`http:` is allowed only on localhost); `lang` is unsupported; `generateAddUrl` got something other than a handle or DID; or a cookie helper got an invalid option |
| `reserved_param` | `username`, `handle`, `did`, `pdsurl`, `atpstate`, or `error` was used as a custom parameter |
| `missing_params` | A `requiredParams` entry is missing or empty |
| `callback_mismatch` | The callback origin or pathname does not match `callbackUrl` |
| `missing_state` | `atpstate` is missing from the URL, or `expectedState` was empty |
| `state_mismatch` | `atpstate` does not match `expectedState` (possible CSRF) |
| `access_denied` | The user cancelled on @passport |
| `service_error` | @passport returned another `error` (see `err.serviceError`) |
| `invalid_callback` | The URL passed to `parseCallback` is not absolute; `username`/`handle`, `did`, or `pdsurl` is missing or invalid (see [Basic Parameters](#basic-parameters-automatically-extracted-by-parsecallback)) |
| `invalid_token` | A FedCM handle-assist token could not be parsed, or its `username`/`did` fails the same rules as `parseCallback` |
| `crypto_unavailable` | The Web Crypto API is unavailable |

## Standard UI Texts and Icons for Integration

To make it easy for developers to build consistent "Login with @passport" buttons, the client library exports multi-language standard texts and an SVG icon constant `AtPassportUI`.

```typescript
import { AtPassportUI } from '@atpassport/client'; // React-free
import { AtPassportIcon } from '@atpassport/client/ui'; // React component

// English translations
console.log(AtPassportUI.en.title); // "Login with @passport"
console.log(AtPassportUI.en.description); // "@passport is a handle manager that eliminates the need for handle entry across atproto apps."

// Japanese translations
console.log(AtPassportUI.ja.title); // "@passportでログイン"
console.log(AtPassportUI.ja.description); // "@passportは、各atprotoアプリでハンドルを都度入力する手間が省ける共通ハンドルマネージャーです。"

// Standard Icon (SVG String)
const svgString = AtPassportUI.iconSvg;

// Use it in your React component
// <AtPassportIcon size={24} />
```

## FedCM (Native Browser Account Chooser) Handle Input Assist

On Chrome and Chromium 141+, you can use the W3C standard **FedCM (Federated Credential Management API)** to display a native, seamless browser account chooser.
Users can select their registered @passport handle with a single tap, without installing extensions or opening modal redirects.

### 1. Basic Usage

By providing a `fallback` to `requestHandleAssist()`, supported browsers (Chrome, Edge) use the native FedCM sheet, while unsupported browsers (Safari, Firefox) automatically trigger the web redirect flow.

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
      // Fallback for browsers without FedCM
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
> **When to use `passport.isHandleAssistSupported()`**:
> For standard login/assist buttons, keeping the button visible and relying on `fallback` is recommended. Use `isHandleAssistSupported()` only if you want to conditionally render an optional inline browser-autofill icon inside the input element.

### 2. Result Data (`HandleAssistResult`)

When `requestHandleAssist()` succeeds, it returns the following object (or `null` if the user dismissed the chooser):

| Property | Type | Description |
| :--- | :--- | :--- |
| `username` | `string` | The selected Bluesky / atproto handle / username (e.g. `alice.bsky.social`) |
| `did` | `string` | The DID associated with the selected handle. Treat it as an unverified hint until OAuth completes. |
| `token` | `string` | The serialized FedCM handle-assist payload. It is not a bearer token, access token, or authentication credential. |

> [!NOTE]
> - **Automatic Input Fill (`targetInput`)**: If `targetInput` is provided, the selected username is automatically inserted into the input field, firing native `input` and `change` events (compatible with React, Vue, etc.).
> - **User Dismissal Behavior**: If the user closes the browser chooser (via Escape or backdrop click), `fallback` is NOT triggered and `null` is returned silently, preventing unwanted popups when canceled.
> - **Security Boundary**: FedCM results are handle-selection hints, not authentication credentials. Do not use `username`, `did`, or `token` to establish a login session or authorize API requests. Complete atproto OAuth with the returned username and rely on its verified result. The returned `token` is not a bearer token or access token.

### 3. Production Domain Verification

To use FedCM in production, your Relying Party origin must be verified in the [@passport Developer Portal](https://atpassport.net/developers/verify) via DNS TXT record or HTTP well-known file verification.
Verified domains can also display custom Privacy Policy and Terms of Service links directly in the browser's native chooser dialog.

---

## Explained: Parameters and Placeholders

When @passport redirects back to your `callbackUrl`, the following information will be attached as URL parameters.

### Basic Parameters (Automatically extracted by `parseCallback`)

All of these are **hints the user selected on @passport, not verified identity** (see the warning in [Usage](#usage)).

- **`username`**: The handle the user selected (e.g., `alice.bsky.social`). Pass it to atproto OAuth. Handles under TLDs the atproto spec disallows (`.alt`, `.arpa`, `.example`, `.internal`, `.invalid`, `.local`, `.localhost`, `.onion`) are rejected, because resolving them would contact internal hosts. `.test` is allowed for development.
- **`handle`**: Same value as `username`.
- **`did`**: The DID @passport associates with that handle (e.g., `did:plc:xxxxxxxx`). Unverified; do not use it as the user's identity. Only `did:plc` and host-only `did:web` are accepted; a `did:web` host must pass the same rules as `pdsurl`, and ports are allowed only on loopback.
- **`pdsurl`**: The PDS URL @passport associates with that handle. Unverified; do not fetch it from a server. `parseCallback` accepts only `https:` URLs on public hosts: no private or reserved IP literals, IPv6 literals, single-label names, special-use TLDs (`.internal`, `.local`, …), or credentials. Loopback is allowed only when your `callbackUrl` itself is loopback.

The FedCM token parser (`parseHandleAssistToken`) applies the same `username` and `did` rules.
- **`atpstate`**: The state string generated by `generateAuthUrl()` / `generateAddUrl()` for CSRF protection.

*Note: In the standard `generateAuthUrl` → `parseCallback` flow using `@atpassport/client`, @passport securely appends information as standard query parameters (e.g., `&username=...`). By using `parseCallback()`, you can easily receive all these parameters.*

---

## Migrating from 0.2.x to 1.0

1.0 tightens security defaults and fixes the public API. Most apps need only steps 1–4 and 9. A short summary is also available in [CHANGELOG.md](./CHANGELOG.md).

> [!NOTE]
> The @passport service keeps working with 0.2.x. You can upgrade on your own schedule; nothing breaks until you update the package.

### 1. Update the package

```bash
npm install @atpassport/client@beta   # 1.0.0-beta.x
```

Node.js 20 or later is required.

### 2. Always pass the stored `atpstate` to `parseCallback` (most important)

In 0.2.x, omitting `expectedState` (or passing `undefined`/`null` when the cookie was missing) **silently skipped the CSRF check**. In 1.0 it is required and fails closed.

```diff
- const result = passport.parseCallback(req.url);
- const result = passport.parseCallback(req.url, getCookie(req, 'atpstate'));
+ const result = passport.parseCallback(req.url, getCookie(req, 'atpstate') ?? '');
```

If you never stored `atpstate`, start doing so right after `generateAuthUrl()` / `generateAddUrl()`. The new cookie helpers do this for you (see [atpstate cookie helpers](#atpstate-cookie-helpers)). They use the cookie name `__Host-atpstate` by default (https only), so use the helpers on both sides rather than mixing them with your own `atpstate` cookie:

```diff
  const { url, atpstate } = passport.generateAuthUrl();
- document.cookie = `atpstate=${atpstate}; path=/; max-age=600; SameSite=Lax`;
+ setAtpstateCookie(atpstate);                 // browser
+ // or: 'Set-Cookie': serializeAtpstateCookie(atpstate)   (server, HttpOnly)
```

```diff
- const result = passport.parseCallback(req.url, getCookie(req, 'atpstate'));
+ const result = passport.parseCallback(req, readAtpstateCookie(req.headers.get('cookie')));
```

When the cookie has expired or the user opened the callback in another browser, `parseCallback` throws `missing_state`. Treat it as "start the login again".

### 3. Change `requiredParams` to an array

```diff
  const passport = new AtPassport({
    callbackUrl: 'https://myapp.com/callback',
-   requiredParams: { returnTo: 'string' },
+   requiredParams: ['returnTo'],
  });
```

The listed keys are now enforced by TypeScript as well: `generateAuthUrl()` / `generateAddUrl()` require a `customParams` object containing them, and `result.customParams.returnTo` is typed as `string`.

### 4. Import the React icon from `/ui`

The package root no longer imports React, so it works in Node, edge runtimes, and non-React apps.

```diff
- import { AtPassport, AtPassportIcon, AtPassportUI } from '@atpassport/client';
+ import { AtPassport, AtPassportUI } from '@atpassport/client';
+ import { AtPassportIcon } from '@atpassport/client/ui';
```

`AtPassportUI` (texts and SVG string) is still available from the root.

### 5. Switch error handling from messages to codes

All errors are now `AtPassportError` with a stable `code`. Messages may change in future versions.

```diff
  } catch (err) {
-   if (err instanceof Error && err.message.includes('CSRF')) {
+   if (err instanceof AtPassportError && err.code === 'state_mismatch') {
```

| 0.2.x message (starts with) | 1.0 `code` |
| :--- | :--- |
| `Missing required custom parameters` | `missing_params` |
| `Reserved callback parameters cannot be used` | `reserved_param` |
| `Callback URL origin mismatch` / `Callback URL pathname mismatch` | `callback_mismatch` |
| `Missing atpstate` | `missing_state` |
| `Invalid atpstate` | `state_mismatch` |
| `Invalid @passport handle assist token` | `invalid_token` |
| `Web Crypto API is required` | `crypto_unavailable` |
| *(new)* `callbackUrl` is not an absolute URL | `invalid_options` |
| *(new)* missing or malformed `username` / `did` / `pdsurl` | `invalid_callback` |

### 6. Simplify code that handled `null` results

`parseCallback` now validates `username` (or `handle`), `did`, and `pdsurl`, and throws `invalid_callback` if any is missing or malformed. The result fields are `string` instead of `string | null`, and `username`/`handle` are always lowercase.

```diff
  const result = passport.parseCallback(req.url, expectedState);
- if (!result.username) throw new Error('no handle');
- await client.authorize(result.username.toLowerCase());
+ await client.authorize(result.username);
```

`pdsurl` must be a public `https:` URL. Loopback hosts (`localhost`, `127.0.0.0/8`, `[::1]`, `*.localhost`, also over `http:`) are accepted only when your `callbackUrl` is itself on loopback (local development). Private, link-local, and other non-public IP literals and URLs with credentials are rejected.

### 7. Remove `options.handle` from `generateAuthUrl`

The second argument was never used by the @passport service and has been removed.

```diff
- passport.generateAuthUrl({ returnTo }, { handle: 'alice.bsky.social' });
+ passport.generateAuthUrl({ returnTo });
```

To send the user to register a specific handle, use `generateAddUrl(handle, customParams)` as before.

### 8. Make sure `callbackUrl` is an absolute https URL

`new AtPassport()` now throws `invalid_options` unless `callbackUrl` (and `baseUrl` / `fedcm.configURL`, if set) is an absolute `https:` URL. `http:` is accepted only on localhost for development. Build it from your origin, e.g. `` `${window.location.origin}/callback` ``, and if your development server is reached over a LAN IP, use https or `localhost` instead.

### 9. Handle `access_denied` and stop using `error` as a custom parameter

@passport now shows a "Cancel and return" button to 1.0 clients. Catch `access_denied` and send the user back to your login page (see [Handling cancel](#handling-cancel)); otherwise a cancel surfaces as an unhandled error. `error` is now a reserved callback parameter, so rename any custom parameter called `error`.

### Unchanged

- `generateAddUrl(handle, customParams)` (apart from `requiredParams` typing)
- The FedCM API: `requestHandleAssist`, `isHandleAssistSupported`, `parseHandleAssistToken`, `fillInputValue`, and the `fedcm` option
- `AtPassportUI` texts and icon helpers
- The callback parameters sent on success (`username`, `handle`, `did`, `pdsurl`, `atpstate`)

### Checklist

- [ ] `parseCallback` always receives the stored `atpstate` (no single-argument calls remain)
- [ ] No session is created from `did` / `username` before atproto OAuth completes
- [ ] `pdsUrl` is never fetched from the server
- [ ] `returnTo` and other custom parameters are validated before use
- [ ] `requiredParams` is an array
- [ ] `AtPassportIcon` is imported from `@atpassport/client/ui`
- [ ] Error handling checks `error.code`, not `error.message`
- [ ] No `generateAuthUrl(…, { handle })` calls remain
- [ ] `callbackUrl` (and `baseUrl`, if set) is an absolute `https:` URL, or `http://localhost` in development
- [ ] `access_denied` sends the user back to your login page
- [ ] No custom parameter is named `error`
