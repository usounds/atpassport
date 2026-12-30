# Changelog

This package follows [Semantic Versioning](https://semver.org/). The public API is everything exported from `@atpassport/client`, `@atpassport/client/core`, and `@atpassport/client/ui`, plus the `code` values of `AtPassportError`. Error messages are not part of the public API.

## 1.1.0

Backward-compatible feature release adding high-level helpers for FedCM, standard redirects, and direct sign-in via `iss / login_hint` and a one-time `boarding_token` without changing the return type of `parseCallback()`.

### Added

- `cookie` constructor option on `AtPassport` to share `atpstate` cookie defaults across high-level helpers.
- `AtPassport#start(options?)`: tries FedCM first (when enabled), returns `null` on user dismissal, and redirects via same-origin `fallbackUrl` or `generateAuthUrl` + `setAtpstateCookie` on unsupported browsers or recoverable errors.
- `AtPassport#startIfRequested(options?)`: browser helper to call before `resolveCallback()` or `parseCallback()`. Redirects via `window.location.replace` with a fresh `atpstate` cookie when the callback URL strictly carries `iss` with optional `login_hint` / `boarding_token` (rejecting mixed/invalid values with `invalid_callback`). Both `login_hint` and `boarding_token` are forwarded to the atpassport authentication page (or to `fallbackUrl`) and stripped from the callback URL passed to atpassport.
- `AtPassport#createStartRedirectIfRequested(req, customParams?)`: server-side counterpart returning a `302` redirect `Response` for `GET` requests carrying a valid `iss` / optional `login_hint` / optional `boarding_token`, or `null` when initiation parameters are absent. Both `login_hint` and `boarding_token` are forwarded to the atpassport authentication page. Non-GET requests throw `method_not_allowed` and embedded requests throw `embedded_context`.
- `boarding_token` support for direct sign-in: at most one 43-character base64url token (`[A-Za-z0-9_-]{43}`) is accepted as part of login initiation, validated like the SDK's other initiation parameters, forwarded with `login_hint`, stripped from outgoing callback URLs, and rejected by `parseCallback()` with `invalid_callback`. Dropping it in a custom implementation disables automatic completion and leaves the user with normal handle selection.
- First-use app access confirmation for direct sign-in: atpassport displays an inline first-use notice panel on the authentication page (including terms of service and privacy policy links when registered) for an unconfirmed app origin, records confirmation per app origin on the server for the session, and skips the panel for later launches. No separate confirmation modal is shown.
- `AtPassport#resolveCallback(options?)`: synchronous browser helper that reads and clears the `atpstate` cookie, then validates the callback with `parseCallback()`.
- `AtPassport#createLoginRedirect(customParams?)`: builds a `302` `Response` with `Location` and `HttpOnly` `Set-Cookie`.
- `AtPassport#handleCallbackRequest(req)`: synchronous `GET` callback handler returning `{ result, setCookie }`.
- `<AtPassportButton />` component exported from `@atpassport/client/ui` (inline-styled baseline, no external CSS import required; `.` and `./core` remain React-free).
- `AtPassportStartIfRequestedOptions<R>`, `AtPassportResolveCallbackOptions`, and `AtPassportHandleCallbackResult<R>`.
- `method_not_allowed` and `embedded_context` `AtPassportErrorCode` values.
- Automatic `X-Frame-Options: DENY` and `Content-Security-Policy: frame-ancestors 'none'` headers on `createLoginRedirect()` and `createStartRedirectIfRequested()`.
- Embedded-frame rejection (`embedded_context`): server helpers reject `Sec-Fetch-Dest` values `iframe`, `frame`, `fencedframe`, `embed`, and `object`; browser helpers (`start()`, `startIfRequested()`, `resolveCallback()`) reject when `window.self !== window.top` or when accessing `window.top` throws.
- Automatic `{ name: "atpstate", secure: false }` cookie defaults when `callbackUrl` is a plain-HTTP loopback URL (`http://localhost`, `127.0.0.1`, `[::1]`). HTTPS URLs (including `https://localhost`) keep `__Host-atpstate` with `Secure`.
- `AtPassport#clearAtpstateCookie(options?)` instance method matching the client's resolved cookie options.
- `trustCallbackOrigin` opt-in constructor option for reverse-proxy deployments where `req.url` reflects an internal bind address (resolves `pathname` and `search` against `callbackUrl.origin` without reading `Host` / `X-Forwarded-Host`).
- `iss`, `login_hint`, and `boarding_token` are now reserved callback parameter names (rejected with `reserved_param` in `requiredParams` and `customParams`, stripped from outgoing callback URLs, and rejected by `parseCallback()` with `invalid_callback`).

## 1.0.1

Stable release. The following changes apply when upgrading from 0.2.x.

### Breaking changes

- **`parseCallback(url, expectedState)` now requires `expectedState`.** Passing `undefined`, `null`, or `""` throws `missing_state` instead of silently skipping the CSRF check.
- **`parseCallback` validates the callback.** `username` (or `handle`), `did`, and `pdsurl` must be present and well-formed. Otherwise it throws `invalid_callback`. The result fields are now `string` instead of `string | null`, and `username`/`handle` are lowercased.
- **`pdsurl` must be a public `https:` URL** (SSRF hardening). Loopback hosts are accepted only when `callbackUrl` itself is loopback (local development). Private, link-local, CGNAT, multicast and other non-public IP literals, IPv6 literals, single-label hosts, special-use TLDs (`.internal`, `.local`, `.arpa`, `.onion`, …), and URLs with credentials are rejected. Never fetch `pdsUrl` from a server regardless; a public hostname can still resolve to an internal address.
- **`requiredParams` is now an array of names** and is enforced at compile time.
  - Before: `requiredParams: { returnTo: 'string' }`
  - After: `requiredParams: ['returnTo']`
  - With `requiredParams` configured, `generateAuthUrl()` / `generateAddUrl()` require a `customParams` object containing every listed key.
- **`generateAuthUrl()` no longer accepts `options.handle`.** The @passport service never used it.
- **All errors are `AtPassportError`** with a `code` property. Code that matched on `error.message` should switch to `error.code`.
- **The package root no longer imports React.** `AtPassportIcon` is only exported from `@atpassport/client/ui`. `AtPassportUI` (texts and SVG string) is still available from the root and from `/ui`.
- **`new AtPassport()` validates `callbackUrl`** and throws `invalid_options` if it is not an absolute URL.
- **`error` is a reserved callback parameter.** Using it in `requiredParams` or custom parameters throws `reserved_param`.
- **A cancel on @passport now reaches your callback.** URLs from `generateAuthUrl()` / `generateAddUrl()` carry `return_errors=1`, so @passport shows a "Cancel and return" button. The callback then gets `error=access_denied`, and `parseCallback` throws `access_denied` (after verifying the state). 0.2.x clients do not send the flag and never receive error callbacks.
- **Unsupported `lang` values throw `invalid_options`** at construction (relevant for untyped JavaScript).
- **`callbackUrl`, `baseUrl`, and `fedcm.configURL` must be `https:`** (`http:` only on localhost), without credentials; otherwise the constructor (or `requestHandleAssist`) throws `invalid_options`.
- **`generateAddUrl(handle)` validates its argument** and throws `invalid_options` unless it is a valid handle or DID.
- **Handles under TLDs the atproto spec disallows** (`.alt`, `.arpa`, `.example`, `.internal`, `.invalid`, `.local`, `.localhost`, `.onion`) are rejected by `parseCallback` (`invalid_callback`), `parseHandleAssistToken` (`invalid_token`), and `generateAddUrl`.
- **Only `did:plc` and host-only `did:web` DIDs are accepted**, by `parseCallback` and `parseHandleAssistToken` alike. A `did:web` host must pass the same public-host rules as `pdsurl` (loopback only in local development; ports only on loopback).
- Node.js 20 or later is required.

### Security

- The callback result is documented as **user-editable hints, not authentication**: never create a session from `did`/`username`, never fetch `pdsUrl` server-side, and validate custom parameters such as `returnTo`. The README example shows an open-redirect-safe `returnTo` check.
- The atpstate cookie helpers default to the name **`__Host-atpstate`**, which a sibling subdomain cannot plant or overwrite (cookie tossing). Options that would make a `__Host-`/`__Secure-` cookie invalid throw `invalid_options` instead of being dropped silently by the browser. For plain-http local development, pass `{ name: 'atpstate' }` to every helper.
- Error messages no longer echo request data: `service_error` omits the raw callback `error` value, and `callback_mismatch` reports only the expected origin/path. `serviceError` is set only for plain codes matching `/^[a-z0-9_]{1,64}$/`.

### Added

- `AtPassportError` and the `AtPassportErrorCode` type.
- `AtPassportCallbackResult<R>` type for the `parseCallback` return value.
- `AtPassportLang` type.
- `parseCallback` accepts a `URL` or a `Request`-like object (`{ url }`) as well as a string. A relative URL throws `invalid_callback`.
- atpstate cookie helpers: `serializeAtpstateCookie`, `readAtpstateCookie`, `clearAtpstateCookie` (server) and `setAtpstateCookie` (browser), with the `AtpstateCookieOptions` / `AtpstateServerCookieOptions` types.
- `access_denied` and `service_error` error codes, and `AtPassportError#serviceError`.

### Migration from 0.2.x

```diff
- import { AtPassport, AtPassportIcon } from '@atpassport/client';
+ import { AtPassport, AtPassportError, readAtpstateCookie } from '@atpassport/client';
+ import { AtPassportIcon } from '@atpassport/client/ui';

  const passport = new AtPassport({
    callbackUrl: 'https://myapp.com/callback',
-   requiredParams: { returnTo: 'string' },
+   requiredParams: ['returnTo'],
  });

- const result = passport.parseCallback(req.url, getCookie(req, 'atpstate'));
+ try {
+   const result = passport.parseCallback(req, readAtpstateCookie(req.headers.get('cookie')));
+ } catch (err) {
+   if (err instanceof AtPassportError && err.code === 'access_denied') return redirect('/login');
+   throw err;
+ }
```

The README ("Migrating from 0.2.x to 1.0") has a prompt you can paste into an AI coding assistant to do the migration.
