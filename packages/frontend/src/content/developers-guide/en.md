---
title: "Implement @passport in an atproto app"
last_updated: "December 27, 2026"
---

@passport provides two handle input methods for atproto apps: direct @passport integration and browser extension input assist.

## 1. @passport Integration

@passport integration works with the following mechanism:

1. Each app transitions to @passport with a `callback` parameter when the Login with @passport button is tapped.
2. @passport lists handles corresponding to that session. When a user taps a handle, the tapped handle is added to the `callback` specified in step 1, and the user is redirected.
3. Each app uses the returned handle to start the OAuth authentication flow.

It is also possible to implement cases where the scope differs depending on where the integration starts by defining the `scope` with custom parameters.

If you perform the redirection directly in step 2, you will be able to provide a more seamless login experience.

## 1-1. Using the Library

We provide an official client library written in TypeScript. It works in browsers, Node.js, and edge runtimes, and handles the CSRF state, cancel callbacks, and validation of the returned values for you.

```bash
npm install @atpassport/client
```

1. **Redirect to @passport ("Sign in with @passport" button)**

   Generate the @passport URL and a single-use `atpstate`, store `atpstate` in a cookie, and redirect the user.

   ```typescript
   import { AtPassport, setAtpstateCookie } from '@atpassport/client';

   const passport = new AtPassport({
     callbackUrl: `${window.location.origin}/callback`,
   });

   const { url, atpstate } = passport.generateAuthUrl();
   setAtpstateCookie(atpstate);
   window.location.assign(url);
   ```

2. **Handle the callback (`/callback` page)**

   On the `/callback` page, verify `atpstate` with `parseCallback()` and use the returned `username` as a hint to start your atproto OAuth flow.

   ```typescript
   import {
     AtPassport,
     AtPassportError,
     readAtpstateCookie,
     clearAtpstateCookie,
   } from '@atpassport/client';

   const passport = new AtPassport({
     callbackUrl: `${window.location.origin}/callback`,
   });

   const expectedState = readAtpstateCookie(document.cookie);
   document.cookie = clearAtpstateCookie({ httpOnly: false }); // a state is single-use

   try {
     const { username } = passport.parseCallback(window.location.href, expectedState);
     await startAtprotoOAuth(username); // username is a hint: trust only what OAuth returns
   } catch (err) {
     if (err instanceof AtPassportError && err.code === 'access_denied') {
       // The user pressed "Cancel" on @passport
     }
   }
   ```

The callback is **not authentication**: never create a session from `did` or `username`, and never fetch `pdsurl` from your server. Server-side (`HttpOnly` cookie) examples, error codes, and the migration guide from 0.2.x are in the [README](https://github.com/usounds/atpassport/blob/main/packages/atpassport-client/README.md). See also [@atpassport/client (npm)](https://www.npmjs.com/package/@atpassport/client).

### FedCM handle input assist (integrated with redirect flow)

On Chrome and Chromium 141 or later, initialize `AtPassport` with `fedcm: true` and call `passport.requestHandleAssist()` to display the browser's native account chooser. By providing `fallback` with the standard redirect flow (`generateAuthUrl()` → `/callback`), unsupported browsers such as Safari or Firefox — as well as environments where FedCM fails — automatically fall back to the redirect flow.

```typescript
import { AtPassport, setAtpstateCookie } from '@atpassport/client';

const passport = new AtPassport({
  callbackUrl: `${window.location.origin}/callback`,
  fedcm: true,
});

const result = await passport.requestHandleAssist({
  targetInput: document.querySelector<HTMLInputElement>('[name="handle"]') ?? undefined,
  fallback: () => {
    // Unsupported browsers or FedCM errors: fall back to standard redirect flow
    const { url, atpstate } = passport.generateAuthUrl();
    setAtpstateCookie(atpstate);
    window.location.assign(url);
    return null;
  },
});

if (result) {
  await startAtprotoOAuth(result.username);
}
```

If the user closes the browser account chooser, `fallback` is not invoked and `null` is returned. When `fallback` runs, handle the return on `/callback` using step 2 above.

The returned `username`, `did`, and `token` are handle-selection hints, not authentication credentials. Do not use them to establish a session or authorize API requests. The `token` is not a bearer token or access token. Complete atproto OAuth from the returned handle and rely only on its verified result.

The RP origin is its client ID. Complete @passport domain verification first. You can optionally register privacy policy and terms of service links in the verified domain settings; each link must use HTTPS on that domain or one of its subdomains. Unsupported browsers continue using the redirect flow through `fallback`.

## 1-2. Without Using the Library

It is also possible to link handle information directly via HTTP redirect without using the library.

1. **Redirect to Authentication Screen**
   Generate a random `atpstate`, store it (for example in a cookie), and redirect users to the following URL.
   - `https://atpassport.net/authentication`
   - **Parameters**:
     - `callback`: The return URL. Must be `https:` (`http:` only on localhost). Query parameters you put on it (custom parameters) are returned unchanged.
     - `atpstate`: A random string for CSRF protection. Always send it and check it on the callback; without it, anyone can make your app accept a handle of their choice.
     - `return_errors=1` (Optional): Shows a "Cancel and return" button. Only works together with `atpstate`.

   **Redirect Example:**
   ```url
   https://atpassport.net/authentication?callback=https%3A%2F%2Fyour-app.com%2Fcallback&atpstate=xyz123&return_errors=1
   ```

2. **Handle Callback**
   When the user selects a handle, they are redirected to your `callback` URL with the following query parameters:
   - `username`: The selected handle / username.
   - `handle`: Same value as `username`.
   - `did`: The handle's DID.
   - `pdsurl`: The PDS URL.
   - `atpstate`: The string you sent.

   **Callback Example:**
   ```url
   https://your-app.com/callback?username=alice.atproto.site&handle=alice.atproto.site&did=did%3Aplc%3Axxx&pdsurl=https%3A%2F%2Fpds.example.com&atpstate=xyz123
   ```

   When the user presses "Cancel and return" (only with `return_errors=1`), the callback carries `error=access_denied` and `atpstate` instead, and no handle. Send the user back to your login page.

3. **Verify the callback**
   - Reject the callback unless `atpstate` matches the stored value, then delete the stored value.
   - Every parameter can be edited by the user. Use `username` only to start atproto OAuth and trust only the identity OAuth returns; never create a session from `did` or `username`.
   - Do not fetch `pdsurl` from your server (SSRF). Use the PDS that OAuth resolves.
   - Validate custom parameters before using them, e.g. allow only same-origin paths for a return URL.

Using these, you can provide a smooth login experience without requiring users to manually input their handles.

> When users go through the @passport authentication flow, if the domain is not registered with @passport, a warning will be displayed indicating that the domain's ownership has not been verified. To provide a secure authentication experience, we recommend registering your domain via the [Developer Portal](/developers/verify).
> In some cases, the operator may reject the registered information.

We have a [sample application](/example) where you can check the actual behavior, including custom parameter passing, cancel, and callback handling.

### v1.1.0: High-Level SDK & Boarding Gate

`@atpassport/client` v1.1.0 adds high-level helpers that handle FedCM, standard redirects, and the `/directory` 1-click Boarding Gate with minimal code:

- **`passport.start(options?)`**: tries FedCM when enabled (returning `null` if dismissed), and otherwise redirects via `fallbackUrl` (same-origin only) or `generateAuthUrl()` + `setAtpstateCookie()`.
- **`passport.resolveCallback(options?)`**: handles both Boarding Gate launches (`?atpboarding=1` via `window.opener` `postMessage` + `POST /api/boarding/redeem` with `credentials: 'omit'`) and standard redirect callbacks (reads & clears the `atpstate` cookie before `parseCallback()`).
- **`passport.createLoginRedirect(customParams?)`**: returns a `302` `Response` with `Location` and an `HttpOnly` `Set-Cookie`.
- **`passport.handleCallbackRequest(req)`**: handles both `GET` redirect callbacks and server-side `POST` Boarding Gate launches in a single handler.
- **`<AtPassportButton />`** (from `@atpassport/client/ui`): drop-in inline-styled React button (`.`, `./core` stay React-free).

Both `resolveCallback()` and `handleCallbackRequest()` return the discriminated union `AtPassportResolvedResult<R>` (`source: 'callback' | 'boarding'`). Narrow on `result.source === 'callback'` when reading `pdsUrl` or `requiredParams`, or supply a default fallback such as `result.customParams.returnTo ?? '/'`.

### Rich Directory, OAuth `client_id` Sync, and `at-store` Lookup

In the Developer Portal settings modal for each verified domain, you can optionally configure:

- **Load from `at-store`**: fetches draft description, category, and `oauthClientId` candidates via `atstore.fyi` official XRPC APIs (never scraping).
- **OAuth `client_id` URL**: fetches your OAuth client metadata JSON with IP pinning and syncs `client_name`, `client_uri`, `policy_uri`, and `tos_uri` as read-only fields (`logo_uri` is ignored).
- **Boarding Gate URL & mode**: reuse your existing `@passport` callback URL. Use `postmessage` (default, works for SPA & SSR) or `post` (server-side handlers that require strict COOP).

## 2. Extension Input Assist

In your web application's login forms, we recommend setting the following attributes for the handle input field (`<input>`):

- **`name="handle"`** (Most recommended): Allows the extension to identify the field most reliably.
- **`id="handle"`**: Can be used as a fallback if `name="handle"` does not work as expected.

By setting these, the @passport extension will automatically recognize the field, and values will be accurately reflected even on sites using advanced frameworks like React.

## Frequently asked questions

### What does @passport add to an atproto app?

@passport lets users choose a previously registered handle and returns the handle, DID, and PDS URL to your callback so your app can start its own OAuth flow.

### Do I need the @atpassport/client library?

No. The TypeScript client library is recommended, but the same flow can be implemented with a direct redirect to the @passport authentication endpoint.

### Why should I verify my domain?

Verified domains avoid the unverified-domain warning during @passport authentication and give users a clearer trust signal before they continue.
