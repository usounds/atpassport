# @atpassport/client

[atpassport](https://atpassport.net) helps users select their handles in atproto apps. The SDK supports handle selection through browser FedCM and web redirects.

[日本語](./README_ja.md)

## Installation

```bash
npm install @atpassport/client
# or
pnpm add @atpassport/client
```

## 1. Sign in from the app to atpassport

Let users select a handle from your login button, then start AT Protocol OAuth with that handle.

Verify your domain in the [developer portal](https://atpassport.net/developers/verify) to use FedCM in production.

### SPA

```ts
import { AtPassport } from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  lang: 'en',
  fedcm: true,
});

// Login button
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

The SDK falls back to a web redirect when FedCM is unavailable and verifies state when the redirect returns.

### Server-side login

Use Fetch API handlers with Next.js, Hono, Cloudflare Workers, or similar frameworks.

```ts
import { AtPassport } from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: 'https://myapp.com/api/atpassport/callback',
  lang: 'en',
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

For browser FedCM with a server-side fallback, use `passport.start({ fallbackUrl: '/api/atpassport/login' })`.

### React login button

```tsx
import { AtPassportButton } from '@atpassport/client/ui';

<AtPassportButton
  passport={passport}
  onSelect={(result) => oauthClient.signIn(result.username)}
/>
```

## 2. Sign in from both the app and atpassport

In addition to the login flow above, users can initiate login from the atpassport Apps directory.

Enable direct sign-in in the developer portal and register your callback or login initiation URL. When initiating login, atpassport appends `iss`, `login_hint`, and `boarding_token` to the callback URL.

```text
https://myapp.com/callback?iss=https%3A%2F%2Fatpassport.net&login_hint=alice.bsky.social&boarding_token=<token>
```

`boarding_token` is a 43-character base64url token (`[A-Za-z0-9_-]{43}`). It is short-lived (5 minutes), single-use, and bound to the atpassport session UUID, the registered callback URL and domain, the target DID, handle, PDS URL, and app origin. Using it requires the atpassport session cookie, and the token is consumed atomically so it cannot be reused. Because it appears in the URL query, do not log it or let it leak through Referer headers, and treat it as untrusted input.

The SDK checks the issuer and validates `login_hint` and `boarding_token` (each optional and at most one; `boarding_token` must match the format above). `startIfRequested()` and `createStartRedirectIfRequested()` automatically forward both `login_hint` and `boarding_token` to the atpassport authentication page (and strip them from the callback URL sent to atpassport). Custom implementations must forward both as well; if `boarding_token` is dropped, automatic completion is unavailable and the user continues via normal handle selection.

When the hinted handle belongs to the current session, the callback URL matches the registered login URL, the app origin is already confirmed for the session, and the `boarding_token` is valid, atpassport completes direct login automatically without account selection. On first use of an app origin, the atpassport authentication page shows an inline first-use notice panel with the app's terms of service and privacy policy links (when registered). The user continues directly by selecting an account or registering a handle; there is no separate confirmation modal. The confirmation is recorded server-side per app origin for the session, and later launches from the same origin skip the notice.

`iss`, `login_hint`, and `boarding_token` are reserved callback parameters: using them in `requiredParams` / `customParams` throws `reserved_param`, and `parseCallback()` rejects callbacks containing any of them with `invalid_callback`.

### SPA

Replace the callback from section 1 with the following.

```ts
async function callback() {
  if (passport.startIfRequested()) return;

  const result = passport.resolveCallback();
  await oauthClient.signIn(result.username);
}
```

`start()`, `startIfRequested()`, and `resolveCallback()` automatically reject execution inside an embedded frame (`window.self !== window.top` or cross-origin `SecurityError`) with `AtPassportError` code `embedded_context`.

### Server-side

Replace the callback from section 1 with the following.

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

If you use `requiredParams`, pass the required values when initiating login.

- SPA: `passport.startIfRequested({ customParams: { returnTo: '/home' } })`
- Server: `passport.createStartRedirectIfRequested(req, { returnTo: '/home' })`

## Security and error handling

- The returned handle assists login. Complete AT Protocol OAuth before issuing an application session. Do not use the returned DID or PDS URL for authentication or server-side requests.
- Treat `iss`, `login_hint`, and `boarding_token` as untrusted input. Never log `boarding_token` or pass it to third-party resources where it could leak via `Referer`; it is short-lived and single-use and is not an authentication result by itself.
- `createLoginRedirect()` and `createStartRedirectIfRequested()` automatically set `Cache-Control: no-store`, `X-Frame-Options: DENY`, and `Content-Security-Policy: frame-ancestors 'none'`. Server helpers also reject embedded `Sec-Fetch-Dest` requests (`iframe`, `frame`, `fencedframe`, `embed`, `object`) with `AtPassportError` code `embedded_context`.
- You should still set `Content-Security-Policy: frame-ancestors 'none'` and `X-Frame-Options: DENY` on your rendered HTML login initiation and callback pages (integrating with your existing CSP).
- When `callbackUrl` uses plain HTTP on a loopback host (`http://localhost`, `http://127.0.0.1`, `http://[::1]`), the SDK automatically defaults cookie options to `{ name: 'atpstate', secure: false }` so local development works without extra configuration. HTTPS URLs (including `https://localhost`) keep `__Host-atpstate` with `Secure`.
- Use `passport.clearAtpstateCookie()` in error handlers (e.g. `catch`) to emit a `Set-Cookie` header matching this client's resolved cookie options.
- Behind a reverse proxy or in container deployments (Next.js standalone, Docker, Cloud Run) where `req.url` reflects an internal bind address like `http://0.0.0.0:3000`, pass `trustCallbackOrigin: true` to `new AtPassport(...)`. The SDK resolves `req.url`'s `pathname` and `search` against the configured `callbackUrl`'s origin without trusting `Host` / `X-Forwarded-Host` headers, while still validating `pathname`.
- Validate custom parameters used as redirect destinations and restrict them to safe same-origin URLs.
- Use `AtPassportError.code` to handle errors. Cancellation is `access_denied`; missing or mismatched state produces `missing_state` / `state_mismatch`; embedded frame requests produce `embedded_context`.

See [CHANGELOG.md](./CHANGELOG.md) for API version history.

## Example prompts for AI coding assistants

### Sign in from the app to atpassport

```text
Integrate @atpassport/client into this existing atproto app.
Users should select a handle from the app's login button and then continue the existing AT Protocol OAuth flow.

- Use start / resolveCallback or createLoginRedirect / handleCallbackRequest according to the app's architecture.
- Fall back to web redirects when FedCM is unavailable.
- Handle state validation, cancellation and session creation after OAuth completion.
- Protect login initiation and callback pages against clickjacking.
- Run tests for ordinary login, cancellation and invalid state.
```

### Sign in from both the app and atpassport

```text
Integrate @atpassport/client for login initiated from both this existing atproto app and the atpassport Apps directory.

- Inspect the existing authentication flow. Use start / resolveCallback for SPA login or createLoginRedirect / handleCallbackRequest on the server.
- Before validating the callback, call startIfRequested() in the browser or createStartRedirectIfRequested(req) on the server. Return immediately when initiation starts a redirect.
- Supply validated requiredParams during initiation if needed.
- Reject initiation inside an iframe. Apply frame-ancestors 'none' and X-Frame-Options: DENY to initiation and callback pages.
- Treat iss, login_hint, boarding_token and callback handles as untrusted information. Complete the existing AT Protocol OAuth flow before issuing an application session.
- Test ordinary login, direct sign-in, cancellation, invalid iss or boarding_token, missing or mismatched state, and iframe initiation.
- Report the actual HTTPS login URL to register in the developer portal and the test results.
```

## Migrating from 0.2.x to 1.0

1.0 tightens security defaults and fixes the public API. The atpassport service keeps working with 0.2.x, so you can upgrade on your own schedule. A summary is in [CHANGELOG.md](./CHANGELOG.md).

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
   - "Invalid atpassport handle assist token" -> `invalid_token`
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

9. Cancel: atpassport now shows a "Cancel and return" button. Catch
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
