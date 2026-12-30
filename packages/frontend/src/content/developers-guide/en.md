---
title: "Implement atpassport in an atproto app"
last_updated: "2026-12-30"
---

atpassport provides two handle input methods for atproto apps: direct atpassport integration and browser extension input assist.

## 1. atpassport Integration

atpassport integration works with the following mechanism:

1. Each app transitions to atpassport with a `callback` parameter when the Login with atpassport button is tapped.
2. atpassport lists handles corresponding to that session. When a user taps a handle, the tapped handle is added to the `callback` specified in step 1, and the user is redirected.
3. Each app uses the returned handle to start the OAuth authentication flow.

It is also possible to implement cases where the scope differs depending on where the integration starts by defining the `scope` with custom parameters.

If you perform the redirection directly in step 2, you will be able to provide a more seamless login experience.

## 1-1. Using the Library

We provide an official client library written in TypeScript. It works in browsers, Node.js, and edge runtimes, and handles the CSRF state, cancel callbacks, and validation of the returned values for you.

```bash
npm install @atpassport/client
```

1. **Redirect to atpassport ("Sign in with atpassport" button)**

   Generate the atpassport URL and a single-use `atpstate`, store `atpstate` in a cookie, and redirect the user.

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
       // The user pressed "Cancel" on atpassport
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

The RP origin is its client ID. Complete atpassport domain verification first. You can optionally register privacy policy and terms of service links in the verified domain settings; both must use HTTPS URLs. For handle verification, the host may be the verified domain or a subdomain; for file and DNS TXT verification, it must exactly match the registered host. The same host rule applies to URLs synced from OAuth metadata via `oauthClientId` and to the atpassport callback URL. Unsupported browsers continue using the redirect flow through `fallback`.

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

> When users go through the atpassport authentication flow, if the domain is not registered with atpassport, a warning will be displayed indicating that the domain's ownership has not been verified. To provide a secure authentication experience, we recommend registering your domain via the [Developer Portal](/developers/verify).
> In some cases, the operator may reject the registered information.

We have a [sample application](/example) where you can check the actual behavior, including custom parameter passing, cancel, and callback handling.

### High-Level SDK & Direct Sign-In

`@atpassport/client` provides high-level helpers for FedCM, standard redirects, and 1-click direct sign-in from `/directory` without changing the return type of `parseCallback()`:

- **`passport.start(options?)`**: tries FedCM when enabled (returning `null` if the user dismisses it), and on unsupported browsers or recoverable errors redirects via `fallbackUrl` (same-origin only) or `generateAuthUrl()` + `setAtpstateCookie()`. Throws `embedded_context` inside an iframe.
- **`passport.startIfRequested(options?)`**: call at the top of your browser `/callback`. When the URL carries `iss` exactly matching the configured issuer, it saves `atpstate`, redirects to `atpassport`, and returns `true` (`login_hint` is optional; invalid or duplicate `iss` / `login_hint` values, or mixing in `username` / `handle` / `did` / `pdsurl` / `atpstate` / `error`, throw `invalid_callback`; an origin or path mismatch throws `callback_mismatch`). When `fallbackUrl` is specified, it does not save `atpstate` and replaces the location with a same-origin URL carrying `iss` / `login_hint`.
- **`passport.resolveCallback(options?)`**: synchronous browser helper that reads and clears the `atpstate` cookie and calls `parseCallback()` (accepts `currentUrl`; requires `document` and throws `embedded_context` inside an iframe).
- **`passport.createLoginRedirect(customParams?)`**: returns a `302` `Response` with `Location` and an `HttpOnly` `Set-Cookie`.
- **`passport.createStartRedirectIfRequested(req, customParams?)`**: server-side counterpart to `startIfRequested()`. Returns a `302` redirect `Response` for a GET request carrying a valid `iss`, or `null` when no initiation parameters are present. Non-GET requests throw `method_not_allowed`, embedded requests throw `embedded_context`, invalid `iss` or mixed parameters throw `invalid_callback`, and an origin or path mismatch throws `callback_mismatch`.
- **`passport.handleCallbackRequest(req)`**: synchronous `GET` callback handler returning `{ result, setCookie }`. Non-GET requests throw `method_not_allowed` and embedded requests throw `embedded_context`.
- **`<AtPassportButton />`** (from `@atpassport/client/ui`): drop-in inline-styled React button (`.`, `./core` stay React-free).

### Rich Directory, OAuth `client_id` Sync, and `at-store` Lookup

In the Developer Portal settings for each verified domain, you can optionally configure:

- **External app info sources**: sync description, icon, localized text, and categories from `at-store` and/or `TOKIMEKI Apps`.
- **OAuth `client_id` URL**: fetches your OAuth client metadata JSON with IP pinning and syncs `client_name`, `client_uri`, `policy_uri`, and `tos_uri` (`logo_uri` is ignored). It also verifies that `metadata.client_id` matches the supplied URL. While an existing or newly supplied `oauthClientId` is set, synced fields including the privacy policy and terms of service URLs cannot be overridden manually (update them through sync or by clearing the setting).
- **atpassport callback URL**: register your existing callback URL (calling `startIfRequested()` / `createStartRedirectIfRequested()` first) or an existing login initiation URL. The host must be the verified domain or a subdomain for handle verification, or exactly match the registered host for file and DNS TXT verification. `atpassport` automatically appends `iss` / `login_hint` when launching, and falls back to normal authentication if the hint does not identify a session account, including automatic selection when Express Login is enabled.
- **Terms of Service & Privacy Policy consent**: atpassport displays links to your registered Terms of Service and Privacy Policy on the authentication screen and Apps directory, but obtaining legal consent, recording consent evidence, and prompting for re-consent after policy updates remain the responsibility of your app.

## 2. Extension Input Assist

In your web application's login forms, we recommend setting the following attributes for the handle input field (`<input>`):

- **`name="handle"`** (Most recommended): Allows the extension to identify the field most reliably.
- **`id="handle"`**: Can be used as a fallback if `name="handle"` does not work as expected.

By setting these, the atpassport extension will automatically recognize the field, and values will be accurately reflected even on sites using advanced frameworks like React.

## Frequently asked questions

### What does atpassport add to an atproto app?

atpassport lets users choose a previously registered handle and returns the handle, DID, and PDS URL to your callback so your app can start its own OAuth flow.

### Do I need the @atpassport/client library?

No. The TypeScript client library is recommended, but the same flow can be implemented with a direct redirect to the atpassport authentication endpoint.

### Why should I verify my domain?

Verified domains avoid the unverified-domain warning during atpassport authentication and give users a clearer trust signal before they continue.

### App host verification

Choose handle, file, or DNS TXT verification when registering an app in the developer portal. For DNS TXT, if the host is `app.example.com`, add a TXT record at `_atpassport.app.example.com` with the value `"did=did:plc:..."`. For file verification, place a text file at `https://app.example.com/.well-known/atpassport` with the content `atpassport-verification: <DID>` (for example, `atpassport-verification: did:plc:...`). Use the DID displayed in the portal. DNS and file verification apply only to the registered host.
