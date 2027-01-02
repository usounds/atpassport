---
title: "Implement atpassport in an atproto app"
last_updated: "2026-12-31"
---

atpassport provides two handle input methods for atproto apps: direct atpassport integration and browser extension input assist. atpassport integration has two patterns: the standard pattern where the app redirects to atpassport, and bidirectional login where users can also start login to the app from atpassport's Apps directory.

## 1. Pattern 1: App to atpassport

The basic integration where users start from your app's "Login with atpassport" button, go to atpassport, and your app receives the selected handle via the callback.

1. Each app transitions to atpassport with a `callback` parameter when the Login with atpassport button is tapped.
2. atpassport lists handles corresponding to that session. When a user taps a handle, the tapped handle is added to the `callback` specified in step 1, and the user is redirected.
3. Each app uses the returned handle to start the OAuth authentication flow.

It is also possible to implement cases where the scope differs depending on where the integration starts by defining the `scope` with custom parameters.

If you perform the redirection directly in step 2, you will be able to provide a more seamless login experience.

### 1-1. With the SDK (@atpassport/client)

We provide an official client library written in TypeScript. It works in browsers, Node.js, and edge runtimes, and handles the CSRF state, cancel callbacks, validation of the returned values, switching between FedCM and standard redirects, and rejection of execution inside iframes.

```bash
npm install @atpassport/client
```

#### Browser (SPA)

Use `start()` to begin login and `resolveCallback()` to handle the callback. With `fedcm: true`, supported browsers try the FedCM account chooser and return `null` if the user dismisses it. On unsupported browsers or recoverable errors, it automatically falls back to `fallbackUrl` when provided, or to the standard redirect via `generateAuthUrl()` and `setAtpstateCookie()` otherwise.

The following file is a complete example including initialization, the login button handler, `/callback` handling, and error handling. Replace `startAtprotoOAuth()` with your app's atproto OAuth start logic.

```typescript
import { AtPassport, AtPassportError } from '@atpassport/client';

// App-specific: replace with your existing atproto OAuth start logic.
async function startAtprotoOAuth(username: string): Promise<void> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  fedcm: true,
});

// Login button handler
async function login(): Promise<void> {
  try {
    const result = await passport.start();
    // result is null when the user simply dismissed the FedCM chooser
    if (result) await startAtprotoOAuth(result.username);
  } catch (err) {
    if (err instanceof AtPassportError) {
      // e.g. embedded_context: show a generic error on the login screen
      console.error(`atpassport error: ${err.code}`, err.message);
      return;
    }
    throw err;
  }
}

// /callback page handling
async function callback(): Promise<void> {
  try {
    const result = passport.resolveCallback();
    await startAtprotoOAuth(result.username); // username is a hint: trust only what OAuth returns
  } catch (err) {
    if (err instanceof AtPassportError) {
      switch (err.code) {
        case 'access_denied':
          // The user pressed "Cancel" on atpassport. Return to the login screen.
          window.location.replace('/login');
          return;
        case 'missing_state':
        case 'state_mismatch':
          // Missing or mismatched state. Ask the user to restart login.
          window.location.replace('/login?error=state');
          return;
        default:
          // callback_mismatch / invalid_callback / service_error, etc.: generic error
          window.location.replace('/login?error=service');
          return;
      }
    }
    throw err;
  }
}

// Wiring example: login button (id="login-button") and /callback page
document.querySelector('#login-button')?.addEventListener('click', () => {
  void login();
});
if (window.location.pathname === '/callback') {
  void callback();
}
```

- `start()` resolves to `{ username, did, token }`. These values are handle-selection hints, not authentication credentials. Do not use them to establish a session or authorize API requests; use `username` as the input hint for atproto OAuth. The `token` is not a bearer token or access token.
- The FedCM client ID is the RP origin. To use FedCM in production, verify your domain in the [Developer Portal](/developers/verify).
- To fall back from FedCM to a server-side login initiation route in the browser, use `passport.start({ fallbackUrl: '/api/atpassport/login' })` (`fallbackUrl` must be same-origin).
- When `requiredParams` is configured, pass `customParams` such as `start({ customParams: { ... } })`.
- Browser helpers (`start()` / `resolveCallback()`) throw `embedded_context` in embedded contexts such as iframes. `resolveCallback()` requires `document` and accepts `currentUrl` to override the callback URL.
- For bidirectional login that also allows users to start login from atpassport's Apps directory, see "2. Pattern 2: Bidirectional login".

#### Server (Fetch API handlers)

It works with Fetch API style handlers such as Next.js, Hono, and Cloudflare Workers. The following file is a complete example including login initiation, callback handling, and cookie clearing on errors. Replace `startAtprotoOAuth()` with your app's atproto OAuth start logic.

```typescript
import { AtPassport, AtPassportError } from '@atpassport/client';

// App-specific: replace with your existing atproto OAuth authorization URL generation.
async function startAtprotoOAuth(username: string): Promise<URL> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

const passport = new AtPassport({
  callbackUrl: 'https://myapp.example/api/atpassport/callback',
  // Set to true when req.url reflects an internal host behind a reverse proxy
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
    const authUrl = await startAtprotoOAuth(result.username); // username is a hint: trust only what OAuth returns
    return new Response(null, {
      status: 303,
      headers: { Location: authUrl.toString(), 'Set-Cookie': setCookie },
    });
  } catch (err) {
    // Clear the single-use atpstate cookie on errors too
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

- `createLoginRedirect(customParams?)` builds a `302` `Response` with `Location` and an `HttpOnly` `Set-Cookie`, adding `Cache-Control: no-store`, `X-Frame-Options: DENY`, and `Content-Security-Policy: frame-ancestors 'none'`.
- `handleCallbackRequest(req)` is a synchronous callback handler for `GET` returning `{ result, setCookie }`. The `setCookie` value clears the single-use `atpstate` cookie. Non-GET requests throw `method_not_allowed` and embedded requests throw `embedded_context`.
- To clear the cookie in error handlers as well, use `passport.clearAtpstateCookie()`, which matches the instance's cookie settings.
- When using `fedcm: true` on the client and falling back to the server-side login initiation route on unsupported browsers, point `start({ fallbackUrl: '/api/atpassport/login' })` to the URL that calls `createLoginRedirect()`.
- In reverse-proxy setups where `req.url` reflects an internal host such as `http://0.0.0.0:3000`, pass `new AtPassport({ ..., trustCallbackOrigin: true })`. It never trusts `Host` / `X-Forwarded-Host`; it resolves `pathname` and `search` from `req.url` against the configured `callbackUrl` origin and strictly validates `pathname`.

#### React login button

The following component is a complete example including `AtPassport` initialization and error handling. Replace `startAtprotoOAuth()` with your app's atproto OAuth start logic. On the `/callback` page, handle the callback with `passport.resolveCallback()` as in the browser (SPA) example.

```tsx
import { useEffect, useState } from 'react';
import { AtPassport } from '@atpassport/client';
import { AtPassportButton } from '@atpassport/client/ui';

// App-specific: replace with your existing atproto OAuth start logic.
async function startAtprotoOAuth(username: string): Promise<void> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

export function LoginWithAtPassportButton() {
  const [passport, setPassport] = useState<AtPassport | null>(null);

  // Create after mount so window is never accessed during SSR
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

`<AtPassportButton />` is a drop-in React button that needs no external CSS. The package root (`.`) and `./core` stay React-free.

#### SDK API reference (Pattern 1)

- **`passport.start(options?)`**: prefers the native chooser when FedCM is enabled and returns `null` if the user dismisses it. On unsupported browsers or recoverable errors, it automatically redirects via `fallbackUrl` (same-origin only) or `generateAuthUrl()` + `setAtpstateCookie()`. It throws `embedded_context` inside an iframe.
- **`passport.resolveCallback(options?)`**: synchronous browser helper that reads and clears the `atpstate` cookie and calls `parseCallback()`. Accepts `currentUrl` and requires `document`. Throws `embedded_context` inside an iframe.
- **`passport.createLoginRedirect(customParams?)`**: returns a `302` `Response` with `Location` and an `HttpOnly` `Set-Cookie`.
- **`passport.handleCallbackRequest(req)`**: synchronous `GET` callback handler returning `{ result, setCookie }`.
- **`<AtPassportButton />`** (from `@atpassport/client/ui`): drop-in inline-styled React button.

For `startIfRequested()` / `createStartRedirectIfRequested()` used by bidirectional login, see [2-2](#2-2-with-the-sdk).

#### Common notes

- The callback is **not authentication**. Never create a session from `did` or `username`, and never fetch `pdsurl` from your server. Use `username` only as the input to atproto OAuth and trust only the identity OAuth returns.
- Set `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY` on login initiation and callback HTML pages too (merge them into your existing CSP).
- When `callbackUrl` is a plain-HTTP loopback URL (`http://localhost`, `http://127.0.0.1`, `http://[::1]`), Cookie options default to `{ name: 'atpstate', secure: false }`. HTTPS URLs, including `https://localhost`, keep `__Host-atpstate` with `Secure`.
- Other error codes (`missing_state`, `state_mismatch`, `callback_mismatch`, `invalid_callback`, `service_error`, `method_not_allowed`, `embedded_context`, and so on) can be distinguished with `AtPassportError.code`. To clear the cookie in an error handler, use `passport.clearAtpstateCookie()`.
- The low-level APIs (`generateAuthUrl()`, `parseCallback()`, `requestHandleAssist()`, and so on) remain available. See the [README](https://github.com/usounds/atpassport/blob/main/packages/atpassport-client/README.md) and [CHANGELOG](https://github.com/usounds/atpassport/blob/main/packages/atpassport-client/CHANGELOG.md) for individual behavior and migration steps.

### 1-2. Without the SDK

You can also implement the integration without the SDK using only Fetch API `Request` / `Response`. The following is a framework-independent example. All behaviors the SDK provides — state validation, cookie management, input validation, embedded-context rejection, and security headers on redirect responses — must be implemented by your app.

#### Prerequisites

- The callback URL must use `https:`. `http:` is allowed only for local development on `localhost`, `127.0.0.1`, `[::1]`, and `*.localhost`.
- The following query parameter names are reserved by atpassport. Do not use them for custom parameters, and validate any custom query parameters already present on the callback URL, because they are returned as-is.
  - `username` / `handle` / `did` / `pdsurl` / `atpstate` / `error` / `iss` / `login_hint` / `boarding_token`

#### Starting login

Generate `atpstate` with a cryptographically secure random value, store it in a cookie, and redirect to the atpassport authentication page.

- Recommended cookie: name `__Host-atpstate` with `Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600`.
- For plain-HTTP local development, use the cookie name `atpstate` without `Secure`.
- Adding `return_errors=1` makes atpassport show "Cancel and return" and return `error=access_denied` with `atpstate` to the callback.
- Add `Cache-Control: no-store`, `X-Frame-Options: DENY`, and `Content-Security-Policy: frame-ancestors 'none'` to the redirect response.

If `crypto.randomUUID()` is unavailable, generate a sufficiently long random value with `crypto.getRandomValues()`.

#### Handling the callback

Process the callback endpoint in the following order.

1. **Method restriction**: reject anything other than `GET` with `405 Method Not Allowed`.
2. **Reject embedded contexts**: reject requests whose `Sec-Fetch-Dest` is `iframe`, `frame`, `fencedframe`, `embed`, or `object`. When rendering login initiation or callback pages in the browser, also reject when `window.self !== window.top` (including a cross-origin `SecurityError`). Set `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY` on HTML pages.
3. **URL match**: verify that the request URL's `origin` and `pathname` exactly match the registered callback URL. In reverse-proxy setups where `req.url` reflects an internal host such as `http://0.0.0.0:3000`, do not trust `Host` / `X-Forwarded-Host`; reattach `pathname` and `search` to the configured callback URL origin and validate.
4. **Reject direct-login parameters (Pattern 1)**: if the callback URL carries `iss`, `login_hint`, or `boarding_token`, do not treat it as a normal callback result; reject it. For bidirectional login, see [2-3](#2-3-without-the-sdk).
5. **`atpstate` validation**: after the URL match check, read `atpstate` from both the cookie and the query parameter and reject if they are missing or do not match. Delete the cookie immediately after reading it (regardless of success or failure) so it is single-use.
6. **`error` evaluation**: evaluate after validating `atpstate`. `error=access_denied` means cancellation, so send the user back to the login screen. Handle other errors as generic errors without displaying the raw value.
7. **Callback parameter validation**: require `username` (or `handle`), `did`, and `pdsurl` to be present and valid; reject otherwise.

Implement the same validation rules as the SDK in your app.

- `username` / `handle`: must be a valid atproto handle and not use a disallowed TLD (`alt`, `arpa`, `example`, `internal`, `invalid`, `local`, `localhost`, `onion`). Lowercase it after validation.
- `did`: accept only `did:plc:<...>` or host-only `did:web:<host>`. The `did:web` host must satisfy the same public-host rules as `pdsurl`, and ports are allowed only for local-development loopback. The authority must be only the host (and port for loopback), with no path segments or credentials.
- `pdsurl`: accept only a public `https:` URL without credentials. Reject private/reserved IPv4 ranges, IPv6 literals, single-label hosts, and special-use TLDs. Loopback is allowed only when `callbackUrl` itself is loopback. Treat it as user-editable: never fetch it from your server; use the PDS resolved by OAuth.

#### Complete example (Fetch API handlers)

The following single file includes login initiation, callback handling, validation helpers, and error/cancel handling. Replace `startAtprotoOAuth()` with your app's atproto OAuth start logic.

```typescript
const ATPASSPORT_ORIGIN = 'https://atpassport.net';
const CALLBACK_URL = 'https://myapp.example/api/atpassport/callback';
const COOKIE_NAME = '__Host-atpstate';

// For plain-HTTP local development, use COOKIE_NAME = 'atpstate' and drop the Secure attribute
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

// --- Same callback validation rules as the SDK ---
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
  if (h.startsWith('[')) return false; // IPv6 literals are not allowed
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return !isNonPublicIpv4(h);
  if (!h.includes('.')) return false; // single-label hosts are not allowed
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
  // The authority must be host[:port] only; reject paths and credentials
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

// App-specific: replace with your existing atproto OAuth start logic.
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

  // Reject direct-login parameters mixed into a normal callback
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
    const authUrl = await startAtprotoOAuth(username); // username is a hint: trust only what OAuth returns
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

#### Error handling

- Cancellation (`error=access_denied`): return the user to the login screen.
- Missing or mismatched state: ask the user to restart login.
- Callback URL mismatch or invalid parameters: show a generic error page without revealing detailed reasons.
- Service errors from atpassport: never display the raw `error` value; treat them as generic errors.

For bidirectional login support, see "2. Pattern 2: Bidirectional login".

## 2. Pattern 2: Bidirectional login

In addition to Pattern 1, users can start login to your app from atpassport's Apps directory (`/directory`). Login initiation from atpassport to your app uses OIDC (OpenID Connect) compliant `iss` / `login_hint` parameters together with a short-lived one-time `boarding_token`.

1. When a user chooses an app in `/directory`, atpassport redirects to the registered atpassport callback URL with `iss`, `login_hint`, and `boarding_token`.
2. The app treats the request as login initiation, stores a fresh `atpstate`, and redirects to the atpassport authentication page with `login_hint` and `boarding_token`. Do not forward `iss` to atpassport.
3. If the app origin is new for the session, the atpassport authentication page shows an inline first-use notice panel with the app's terms of service and privacy policy links (when registered). Selecting an account or registering a handle continues directly; there is no separate confirmation modal. The confirmation is recorded server-side per app origin for the session.
4. When the session has a matching account, the callback URL matches the registered login URL, the app origin is confirmed for the session, and the `boarding_token` is valid, atpassport consumes the token and redirects to the callback automatically without handle selection.
5. Otherwise (missing/invalid/expired/reused token, unconfirmed origin, or no matching session account) atpassport falls back to the normal handle-selection screen. Express Login auto-selection is disabled when `login_hint` or `boarding_token` is present.

This is an addition to the Pattern 1 implementation: handle the initiation parameters at the top of your callback. Also enable direct login and register the callback URL in the developer portal (see [2-4](#2-4-developer-portal-settings)).

### 2-1. Common notes

- The parameters passed when launching from `/directory` are the OIDC-compliant `iss` and `login_hint` plus `boarding_token`: `?iss=<atpassport origin>&login_hint=<handle>&boarding_token=<token>`. `login_hint` is a hint to identify the user, and `boarding_token` is a login-initiation token, not an authentication result.
- When the callback URL carries `iss`, `login_hint`, or `boarding_token`, do not treat it as a normal callback result; handle it as direct login first.
- `iss` must appear exactly once and exactly match the configured atpassport origin (usually `https://atpassport.net`). `login_hint` is optional (at most one, non-empty after trimming, and at most 253 characters). `boarding_token` is optional (at most one) and must match `^[A-Za-z0-9_-]{43}$`.
- Mixing in `username`, `handle`, `did`, `pdsurl`, `atpstate`, or `error` is rejected. If invalid, reject the request as an error instead of falling back to a normal callback.
- Reject if the callback URL's `origin` or `pathname` does not match the registered URL.
- `boarding_token` is a short-lived (5 minutes), single-use token bound to the atpassport session UUID, the registered callback URL and domain, the target DID, handle, PDS URL, and app origin. Using it requires the atpassport session cookie, and it is consumed atomically so it cannot be reused. Because it appears in the URL query, do not log it or let it leak via `Referer`, and treat it as untrusted input.
- On first use of an app origin in a session, the authentication page shows the inline first-use notice panel and records confirmation per app origin on the server; later launches from the same origin skip it.

### 2-2. With the SDK

In the browser, call `startIfRequested()`; on the server, call `createStartRedirectIfRequested()` before normal callback handling. Replace your Pattern 1 `/callback` handling with the complete examples below to enable bidirectional login. These helpers validate `iss`, `login_hint`, and `boarding_token`, and automatically forward both `login_hint` and `boarding_token` to the atpassport authentication page (and strip them from the callback URL passed to atpassport). Custom implementations must forward both as well; if `boarding_token` is dropped, automatic completion is unavailable and the user continues via normal handle selection.

#### Browser (SPA)

Call `startIfRequested()` before `resolveCallback()` or `parseCallback()`. The following file is a complete example that replaces the Pattern 1 `/callback` handler with bidirectional login support. Replace `startAtprotoOAuth()` with your app's atproto OAuth start logic.

```typescript
import { AtPassport, AtPassportError } from '@atpassport/client';

// App-specific: replace with your existing atproto OAuth start logic.
async function startAtprotoOAuth(username: string): Promise<void> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  fedcm: true,
});

// /callback page handling
async function callback(): Promise<void> {
  try {
    // Handle direct-login initiation (iss / login_hint) first
    if (passport.startIfRequested()) return;

    const result = passport.resolveCallback();
    await startAtprotoOAuth(result.username); // username is a hint: trust only what OAuth returns
  } catch (err) {
    if (err instanceof AtPassportError) {
      switch (err.code) {
        case 'access_denied':
          // The user pressed "Cancel" on atpassport. Return to the login screen.
          window.location.replace('/login');
          return;
        case 'missing_state':
        case 'state_mismatch':
          // Missing or mismatched state. Ask the user to restart login.
          window.location.replace('/login?error=state');
          return;
        default:
          // callback_mismatch / invalid_callback / service_error, etc.: generic error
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

- When initiation parameters are absent, it returns `false`, so normal callback processing continues.
- `startIfRequested()` redirects to atpassport with `window.location.replace`; when it returns `true`, do not run the rest of the handler.
- When `requiredParams` is configured, pass `customParams` such as `startIfRequested({ customParams: { ... } })`.
- When `fallbackUrl` is specified, `startIfRequested()` does not store `atpstate`; it redirects with `window.location.replace` to a same-origin URL carrying `iss`, `login_hint`, and `boarding_token`. If the fallback destination starts login on the server, do not mix it with the SPA `/callback`: handle the flow consistently on the server from direct login through callback (make the atpassport callback URL registered in the developer portal match the server's `callbackUrl`, and use `createStartRedirectIfRequested()` and `handleCallbackRequest()` on the same route).
- `startIfRequested()` throws `embedded_context` in embedded contexts such as iframes.

#### Server (Fetch API handlers)

Call `createStartRedirectIfRequested()` before `handleCallbackRequest()`. The following file is a complete example that replaces the Pattern 1 server implementation with bidirectional login support. Replace `startAtprotoOAuth()` with your app's atproto OAuth start logic.

```typescript
import { AtPassport, AtPassportError } from '@atpassport/client';

// App-specific: replace with your existing atproto OAuth authorization URL generation.
async function startAtprotoOAuth(username: string): Promise<URL> {
  throw new Error(`Replace startAtprotoOAuth with your atproto OAuth flow (username: ${username})`);
}

const passport = new AtPassport({
  callbackUrl: 'https://myapp.example/api/atpassport/callback',
  // Set to true when req.url reflects an internal host behind a reverse proxy
  // trustCallbackOrigin: true,
});

// GET /api/atpassport/login
export function login(): Response {
  return passport.createLoginRedirect();
}

// GET /api/atpassport/callback
export async function callback(req: Request): Promise<Response> {
  try {
    // Handle direct-login initiation (iss / login_hint / boarding_token) first
    const redirect = passport.createStartRedirectIfRequested(req);
    if (redirect) return redirect;

    const { result, setCookie } = passport.handleCallbackRequest(req);
    const authUrl = await startAtprotoOAuth(result.username); // username is a hint: trust only what OAuth returns
    return new Response(null, {
      status: 303,
      headers: { Location: authUrl.toString(), 'Set-Cookie': setCookie },
    });
  } catch (err) {
    // Clear the single-use atpstate cookie on errors too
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

- `createStartRedirectIfRequested(req, customParams?)` returns a `302` `Response` for direct sign-in when the GET request carries a valid `iss` (with optional `login_hint` / `boarding_token`, which it forwards to the atpassport authentication page). It returns `null` when initiation parameters are absent so normal callback handling can continue.
- When `requiredParams` is configured, pass `customParams` such as `createStartRedirectIfRequested(req, { ... })`.
- Non-GET requests throw `method_not_allowed`, embedded requests throw `embedded_context`, invalid `iss` or mixed parameters throw `invalid_callback`, and an origin or path mismatch throws `callback_mismatch`.

#### Direct sign-in API details

- **`passport.startIfRequested(options?)`**: call at the top of your browser `/callback`. When the URL carries `iss` exactly matching the configured issuer, it saves a fresh `atpstate`, redirects to atpassport, and returns `true`. `login_hint` and `boarding_token` are optional and at most one each; `boarding_token` must match `[A-Za-z0-9_-]{43}`. Both are forwarded to the atpassport authentication page and stripped from the callback URL. Invalid or duplicate `iss` / `login_hint` / `boarding_token` values, or mixing in `username` / `handle` / `did` / `pdsurl` / `atpstate` / `error`, throw `invalid_callback`; an origin or path mismatch throws `callback_mismatch`. When `fallbackUrl` is specified, it does not save `atpstate` and replaces the location with a same-origin URL carrying `iss` / `login_hint` / `boarding_token`. If the fallback destination starts login on the server, do not mix it with the SPA callback; handle direct login through callback on the server's same callback route.
- **`passport.createStartRedirectIfRequested(req, customParams?)`**: call at the top of your server `/callback`. Returns a `302` `Response` for a GET request carrying a valid `iss` (and optional `login_hint` / `boarding_token`), forwarding both to the atpassport authentication page, or `null` when initiation parameters are absent. Non-GET requests throw `method_not_allowed`, embedded requests throw `embedded_context`, invalid `iss` / `login_hint` / `boarding_token` or mixed parameters throw `invalid_callback`, and an origin or path mismatch throws `callback_mismatch`.

### 2-3. Without the SDK

Add the direct sign-in handling to the Pattern 1 callback handler ([1-2](#1-2-without-the-sdk)) after URL validation and before normal callback handling. When the conditions are met, issue a fresh `atpstate`, store it in a cookie, and redirect to the atpassport authentication page with `callback`, `atpstate`, `return_errors=1`, and the received `login_hint` and `boarding_token`. Do not forward `iss` to atpassport.

The following code is a complete replacement for the `callback()` in the 1-2 "Complete example" (it uses the same constants and helpers from the 1-2 file). The `boarding_token` format and count validation matches the SDK's `_classifyStartRequest`.

```typescript
// GET /api/atpassport/callback
// Replace callback() in the 1-2 "Complete example" with this function.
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

  // Direct login (bidirectional login): handle iss or login_hint before normal callback processing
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

  // Reject direct-login parameters mixed into a normal callback (including boarding_token alone)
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
    const authUrl = await startAtprotoOAuth(username); // username is a hint: trust only what OAuth returns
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

- `iss` must appear exactly once and exactly match `ATPASSPORT_ORIGIN` (usually `https://atpassport.net`).
- `login_hint` is optional and may appear zero or one time. Reject empty values, whitespace-only values, and values longer than 253 characters.
- `boarding_token` is optional and may appear zero or one time; reject values that do not match `^[A-Za-z0-9_-]{43}$`. Forward it together with `login_hint` to the atpassport authentication page; if it is dropped, automatic completion is unavailable and the user continues via normal handle selection.
- As in the SDK, login initiation is recognized only when `iss` or `login_hint` is present. `boarding_token` alone does not start direct login, and reserved parameters (including `boarding_token`) must be rejected during normal callback validation.
- Mixing in `username`, `handle`, `did`, `pdsurl`, `atpstate`, or `error` is rejected.
- The callback URL must match the origin and path of the URL registered in the developer portal (see [2-4](#2-4-developer-portal-settings)).

### 2-4. Developer portal settings

In the Developer Portal settings for each verified domain, you can configure bidirectional login and Apps directory display.

- **Direct login**: turn on "Enable direct login" and register the atpassport callback URL. Use your existing callback URL (calling `startIfRequested()` / `createStartRedirectIfRequested()` first) or an existing login initiation URL. The host must be the verified domain or a subdomain regardless of the verification method (subdomains are also allowed for file and DNS TXT verification). `atpassport` automatically appends `iss`, `login_hint`, and a one-time `boarding_token` when launching. The callback implementation must forward both `login_hint` and `boarding_token` to the atpassport authentication page; with a valid token, matching session account, and confirmed app origin, atpassport completes the direct login automatically. Otherwise it falls back to the normal handle-selection screen (Express Login auto-selection is disabled when `login_hint` or `boarding_token` is present). On first use of an app origin, the inline first-use notice panel is shown and confirmation is recorded server-side per app origin for the session.
- **OAuth `client_id` URL**: fetches your OAuth client metadata JSON with IP pinning and syncs `client_name`, `client_uri`, `policy_uri`, and `tos_uri` (`logo_uri` is ignored). It also verifies that `metadata.client_id` matches the supplied URL. While an existing or newly supplied `oauthClientId` is set, synced fields including the privacy policy and terms of service URLs cannot be overridden manually (update them through sync or by clearing the setting).
- **External app info sources**: sync description, icon, localized text, and categories from `at-store` and/or `TOKIMEKI Apps`.
- **Terms of Service & Privacy Policy consent**: atpassport displays links to your registered Terms of Service and Privacy Policy on the authentication screen and Apps directory, but obtaining legal consent, recording consent evidence, and prompting for re-consent after policy updates remain the responsibility of your app.

Host rules depend on the URL type. The direct-login atpassport callback URL and the `oauthClientId` (OAuth `client_id` URL) allow the verified domain or its subdomains regardless of the verification method. By contrast, `client_uri` / `policy_uri` / `tos_uri` in OAuth metadata, manually registered privacy policy and terms of service URLs, and external URLs for AT Store / TOKIMEKI Apps allow subdomains for handle verification (`oauth`) but must exactly match the registered host for file and DNS TXT verification.

> When users go through the atpassport authentication flow, if the domain is not registered with atpassport, a warning will be displayed indicating that the domain's ownership has not been verified. To provide a secure authentication experience, we recommend registering your domain via the [Developer Portal](/developers/verify).
> In some cases, the operator may reject the registered information.

## 3. Extension Input Assist

In your web application's login forms, we recommend setting the following attributes for the handle input field (`<input>`):

- **`name="handle"`** (Most recommended): Allows the extension to identify the field most reliably.
- **`id="handle"`**: Can be used as a fallback if `name="handle"` does not work as expected.

By setting these, the atpassport extension will automatically recognize the field, and values will be accurately reflected even on sites using advanced frameworks like React.

## Frequently asked questions

### What does atpassport add to an atproto app?

atpassport lets users choose a previously registered handle and returns the handle, DID, and PDS URL to your callback so your app can start its own OAuth flow.

### Do I need the @atpassport/client library?

No. The TypeScript client library is recommended, but the same flow can be implemented with a direct redirect to the atpassport authentication endpoint (see "1-2. Without the SDK").

### Why should I verify my domain?

Verified domains avoid the unverified-domain warning during atpassport authentication and give users a clearer trust signal before they continue.

### App host verification

Choose handle, file, or DNS TXT verification when registering an app in the developer portal. For DNS TXT, if the host is `app.example.com`, add a TXT record at `_atpassport.app.example.com` with the value `"did=did:plc:..."`. For file verification, place a text file at `https://app.example.com/.well-known/atpassport` with the content `atpassport-verification: <DID>` (for example, `atpassport-verification: did:plc:...`). Use the DID displayed in the portal. DNS and file verification apply only to the registered host.

We have a [sample application](/example) where you can check the actual behavior, including custom parameter passing, cancel, and callback handling.
