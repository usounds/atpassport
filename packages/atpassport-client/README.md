# @atpassport/client

[@passport](https://atpassport.net) is a service designed to eliminate the need for handle entry across applications in the atproto ecosystem.
Using this client library, you can integrate a @passport-powered "handle input assist feature" into your web applications.

*For the Japanese documentation, please see [README_ja.md](./README_ja.md).*

## Features
- **React-free core** (`@atpassport/client` works in Node, edge runtimes, and browsers; React components live in `@atpassport/client/ui`)
- **High-level v1.1.0 helpers** (`start`, `resolveCallback`, `createLoginRedirect`, `handleCallbackRequest`, `<AtPassportButton />`)
- **Boarding Gate support** (1-click launch from `atpassport.net/directory` via `postMessage` or server-side `POST`)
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

The flow has two steps: send the user to @passport, then verify the callback. Store `atpstate` between them so the callback can be checked against CSRF. Both steps can run in the browser or on a server, so pick the example that matches your app.

> [!WARNING]
> **The callback is not authentication.** `username`, `did`, `pdsurl`, and your custom parameters arrive as URL parameters that the user can edit. `atpstate` only proves the callback belongs to this browser's login attempt.
> - Use `username` only as the input to atproto OAuth, and trust only the identity OAuth returns. **Never create a session from `did` or `username`.**
> - **Never fetch `pdsUrl` from your server** (SSRF). Use the PDS that OAuth resolves.
> - **Validate custom parameters** before using them, e.g. allow only same-site relative paths for `returnTo` (open redirect).

### Browser-only apps (SPA, static sites)

Everything runs in the browser, e.g. together with `@atproto/oauth-client-browser`.

```typescript
import {
  AtPassport,
  AtPassportError,
  setAtpstateCookie,
  readAtpstateCookie,
  clearAtpstateCookie,
} from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`, // Required: absolute URL to come back to
  lang: 'en',                   // Optional: 'en', 'ja', 'pt', 'de', 'fr', 'es'
  requiredParams: ['returnTo'], // Optional: custom parameters that must round-trip
});

// 1. "Login with @passport" button
export function login() {
  // 'returnTo' is required at compile time and at runtime
  const { url, atpstate } = passport.generateAuthUrl({ returnTo: '/home' });
  setAtpstateCookie(atpstate); // __Host-atpstate; Secure; SameSite=Lax; Max-Age=600 (https only)
  window.location.assign(url);
}

// 2. On the /callback page
export async function handleCallback() {
  const expectedState = readAtpstateCookie(document.cookie);
  document.cookie = clearAtpstateCookie({ httpOnly: false }); // a state is single-use
  try {
    // The stored state is required ("" fails closed).
    const result = passport.parseCallback(window.location.href, expectedState);

    // Custom params are user-editable: never redirect to them unchecked
    const returnTo = safeReturnTo(result.customParams.returnTo);

    // `username` is only a hint. Continue with atproto OAuth and trust its result.
    await oauthClient.signIn(result.username, { state: returnTo });
  } catch (err) {
    if (err instanceof AtPassportError && err.code === 'access_denied') {
      window.location.replace('/login'); // the user pressed "Cancel" on @passport
      return;
    }
    throw err;
  }
}
```

### Apps with a server (Next.js, Hono, Remix, Cloudflare Workers, ...)

With a server, the state can live in an `HttpOnly` cookie that scripts cannot read. Example with Fetch-style handlers:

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
  lang: 'en',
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
  const headers = new Headers({ 'Set-Cookie': clearAtpstateCookie() }); // a state is single-use
  try {
    // Accepts the Request itself
    const result = passport.parseCallback(req, readAtpstateCookie(req.headers.get('cookie')));
    const returnTo = safeReturnTo(result.customParams.returnTo);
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
```

> [!TIP]
> If your framework gives you a relative `req.url` (Express, Fastify), pass the absolute URL instead, e.g. `` `${req.protocol}://${req.get('host')}${req.originalUrl}` ``. `parseCallback` checks it against `callbackUrl`.

You can also mix the two: redirect from the browser with `setAtpstateCookie`, and verify on the server with `readAtpstateCookie` and `clearAtpstateCookie()`.

### Validating `returnTo`

Both examples use this helper. It allows only paths on your own origin:

```typescript
/**
 * Parses the value like a browser would, because string checks miss tricks
 * such as "/\t/evil.example" or "/..//evil.example".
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

### atpstate cookie helpers

| Function | Runs on | Purpose |
| :--- | :--- | :--- |
| `setAtpstateCookie(atpstate, options?)` | browser | Writes the cookie via `document.cookie` (never `HttpOnly`) |
| `serializeAtpstateCookie(atpstate, options?)` | server | `Set-Cookie` value. Defaults: `__Host-atpstate=…; Path=/; Max-Age=600; HttpOnly; Secure; SameSite=Lax` |
| `readAtpstateCookie(cookies, options?)` | both | Reads the state from `document.cookie` or a `Cookie` header. Returns `""` when absent |
| `clearAtpstateCookie(options?)` | both | Cookie string that deletes the cookie. Server: send it as `Set-Cookie`. Browser: `document.cookie = clearAtpstateCookie({ httpOnly: false })` |

`options`: `name` (default `"__Host-atpstate"`), `path` (default `"/"`), `domain`, `maxAge` (seconds, default 600), `secure`, and `httpOnly` (`serializeAtpstateCookie` / `clearAtpstateCookie` only, default `true`).

- **Why `__Host-`:** browsers accept a `__Host-` cookie only if it is `Secure`, has `Path=/`, and has no `Domain`. A sibling subdomain therefore cannot plant or overwrite it (cookie tossing). Keep the default in production. The helpers throw `invalid_options` for options that would break these rules, instead of letting the browser drop the cookie silently.
- **Plain-http local development:** `__Host-` needs https, so pass `{ name: 'atpstate' }` to *every* helper (and `secure: false` to `serializeAtpstateCookie` / `clearAtpstateCookie`), e.g. only when `location.protocol === 'http:'` or `NODE_ENV !== 'production'`.
- `SameSite` is always `Lax`, because `Strict` would drop the cookie on the redirect back from @passport.

### Handling cancel

Clients using this library tell @passport that they understand error callbacks, so @passport shows a **"Cancel and return to {your domain}"** button. When the user presses it, your callback receives `?error=access_denied&atpstate=...`, and `parseCallback` throws `AtPassportError` with code `access_denied` (after verifying the state). Send the user back to your login page.

Other `error` values, if @passport ever sends them, throw `service_error`. `err.serviceError` holds the value only if it is a plain code (`/^[a-z0-9_]{1,64}$/`); the raw value never appears in `err.message`.

### Error handling

Every error thrown by this library is an `AtPassportError`. Branch on `error.code` rather than `error.message`; messages may change between versions.

| `code` | When |
| :--- | :--- |
| `invalid_options` | `callbackUrl`, `baseUrl`, or a FedCM `configURL` is not an `https:` URL (`http:` is allowed only on localhost); `lang` is unsupported; `generateAddUrl` got something other than a handle or DID; or a cookie helper got an invalid option |
| `reserved_param` | `username`, `handle`, `did`, `pdsurl`, `atpstate`, `error`, or `atpboarding` was used as a custom parameter |
| `missing_params` | A `requiredParams` entry is missing or empty |
| `callback_mismatch` | The callback origin or pathname does not match `callbackUrl` |
| `missing_state` | `atpstate` is missing from the URL, or `expectedState` was empty |
| `state_mismatch` | `atpstate` does not match `expectedState` (possible CSRF) |
| `access_denied` | The user cancelled on @passport |
| `service_error` | @passport returned another `error` (see `err.serviceError`) |
| `invalid_callback` | The URL passed to `parseCallback` is not absolute; `username`/`handle`, `did`, or `pdsurl` is missing or invalid (see [Basic Parameters](#basic-parameters-automatically-extracted-by-parsecallback)) |
| `invalid_token` | A FedCM handle-assist token could not be parsed, or its `username`/`did` fails the same rules as `parseCallback` |
| `crypto_unavailable` | The Web Crypto API is unavailable |
| `boarding_unavailable` | Boarding Gate handshake could not start (`window.opener` missing or closed) |
| `boarding_timeout` | Timed out waiting for the Boarding Gate `postMessage` ticket |
| `invalid_ticket` | Boarding Gate ticket is missing, expired, already consumed, or malformed |
| `invalid_origin` | Request `Origin` or `Sec-Fetch-*` header did not match the configured @passport origin |
| `method_not_allowed` | `handleCallbackRequest()` received an HTTP method other than `GET` or `POST` |

## High-Level API (v1.1.0)

### Browser-only (SPA)

```typescript
import { AtPassport } from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  fedcm: true,
});

// Login button (FedCM -> automatic redirect fallback; returns null on dismissal)
const picked = await passport.start();
if (picked) await oauthClient.signIn(picked.username);

// /callback page (handles both ?atpboarding=1 and standard redirect callbacks)
const result = await passport.resolveCallback();
await oauthClient.signIn(result.username);
```

### Server-side (Next.js / Hono / Cloudflare Workers)

```typescript
// Browser login button (same-origin fallbackUrl only)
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

### Drop-in React Button (`@atpassport/client/ui`)

```tsx
import { AtPassportButton } from '@atpassport/client/ui';

<AtPassportButton
  passport={passport}
  onSelect={(result) => oauthClient.signIn(result.username)}
/>
```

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
      // Fallback for browsers without FedCM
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

1.0 tightens security defaults and fixes the public API. The @passport service keeps working with 0.2.x, so you can upgrade on your own schedule. A summary is in [CHANGELOG.md](./CHANGELOG.md).

Paste the prompt below into your AI coding assistant (Claude Code, Cursor, Copilot, ...) at the root of your app.

```text
Upgrade @atpassport/client in this project from 0.2.x to 1.0.
First find every place that uses the package, then apply each change below.
Do not change unrelated code.
Docs: https://github.com/usounds/atpassport/blob/main/packages/atpassport-client/README.md

1. Install the new version: `npm install @atpassport/client` (use the
   project's package manager). Node.js 20 or later is required.

2. CSRF state (most important). `parseCallback(url, expectedState)` now
   requires the stored `atpstate` and fails closed. In 0.2.x, omitting it (or
   passing undefined/null) silently skipped the check.
   - Right after every `generateAuthUrl()` / `generateAddUrl()`, store
     `atpstate`: in the browser `setAtpstateCookie(atpstate)`; on a server send
     `Set-Cookie: serializeAtpstateCookie(atpstate)`.
   - In the callback, read it with `readAtpstateCookie(...)` (browser:
     `document.cookie`; server: `request.headers.get('cookie')`) and pass it as
     the second argument of `parseCallback`.
   - Then delete it: in the browser
     `document.cookie = clearAtpstateCookie({ httpOnly: false })`; on a server
     `Set-Cookie: clearAtpstateCookie()`.
   - Replace hand-written `atpstate` cookies with these helpers on both sides.
     Their default cookie name is `__Host-atpstate` (https only). For
     plain-http local development, pass `{ name: 'atpstate' }` to every helper
     and `secure: false` to `serializeAtpstateCookie` / `clearAtpstateCookie`.
   - `parseCallback` also accepts a `Request` or `URL`. With Express or
     Fastify, pass an absolute URL, not the relative `req.url`.
   - Treat `missing_state` (cookie expired, opened in another browser) as
     "start the login again".

3. `requiredParams` is now an array: `{ returnTo: 'string' }` becomes
   `['returnTo']`. TypeScript then requires those keys in
   `generateAuthUrl()` / `generateAddUrl()`, and `result.customParams.returnTo`
   is typed as `string`.

4. Import `AtPassportIcon` from `@atpassport/client/ui`. The package root no
   longer imports React. `AtPassportUI` is still exported from the root.

5. All errors are `AtPassportError` with a stable `code`. Replace checks on
   `err.message` with `err.code`:
   - "Missing required custom parameters" -> `missing_params`
   - "Reserved callback parameters cannot be used" -> `reserved_param`
   - "Callback URL origin/pathname mismatch" -> `callback_mismatch`
   - "Missing atpstate" -> `missing_state`
   - "Invalid atpstate" -> `state_mismatch`
   - "Invalid @passport handle assist token" -> `invalid_token`
   - "Web Crypto API is required" -> `crypto_unavailable`
   New codes: `invalid_options`, `invalid_callback`, `access_denied`,
   `service_error`.

6. `parseCallback` now validates `username`/`handle`, `did`, and `pdsurl`,
   and throws `invalid_callback` if any is missing or malformed. The result
   fields are `string` instead of `string | null`, and `username`/`handle` are
   lowercase. Remove the now-redundant null checks and `.toLowerCase()` calls.

7. Remove the second argument of `generateAuthUrl(customParams, { handle })`.
   It was never used. Keep `generateAddUrl(handle, customParams)` as is.

8. `callbackUrl` (and `baseUrl` / `fedcm.configURL`, if set) must be an
   absolute `https:` URL; `http:` is allowed only on localhost. Otherwise
   `new AtPassport()` throws `invalid_options`. Build it from the origin, e.g.
   `${window.location.origin}/callback`.

9. Cancel: @passport now shows a "Cancel and return" button. Catch
   `AtPassportError` with code `access_denied` from `parseCallback` and send
   the user back to the login page. `error` is now a reserved callback
   parameter (like `username`, `handle`, `did`, `pdsurl`, `atpstate`), so
   rename any custom parameter named `error`.

Also fix these security issues if you find them:
- A session or login created from `did` / `username` before atproto OAuth
  completes. They are user-editable hints; use `username` only as OAuth input.
- Server-side requests to `pdsUrl` (SSRF). Use the PDS that OAuth resolves.
- Redirects to `returnTo` or other custom parameters without validation (open
  redirect). Allow only paths on the app's own origin.

Unchanged: `generateAddUrl`, the FedCM API (`requestHandleAssist`,
`isHandleAssistSupported`, `parseHandleAssistToken`, `fillInputValue`, the
`fedcm` option), `AtPassportUI`, and the callback parameters on success.

When done, run the type checker, tests, and linter. Report what you changed
and anything you could not migrate.
```
