# Changelog

This package follows [Semantic Versioning](https://semver.org/). The public API is everything exported from `@atpassport/client`, `@atpassport/client/core`, and `@atpassport/client/ui`, plus the `code` values of `AtPassportError`. Error messages are not part of the public API.

## 1.0.0-beta.1

First 1.0 beta. The API is intended to be final; breaking changes may still land between betas if real-world feedback requires them.

### Breaking changes

- **`parseCallback(url, expectedState)` now requires `expectedState`.** Passing `undefined`, `null`, or `""` throws `missing_state` instead of silently skipping the CSRF check.
- **`parseCallback` validates the callback.** `username` (or `handle`), `did`, and `pdsurl` must be present and well-formed (`pdsurl` must be `https:`, or `http:` on loopback). Otherwise it throws `invalid_callback`. The result fields are now `string` instead of `string | null`, and `username`/`handle` are lowercased.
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
- Node.js 20 or later is required.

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

See the full step-by-step guide in the README ("Migrating from 0.2.x to 1.0").
