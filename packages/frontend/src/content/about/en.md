---
title: "About atpassport"
last_updated: "December 27, 2026"
---

Save your atproto handles in [My handles](/handles). When you choose “Sign in with atpassport” in a supported app such as skyblur.uk or rito.blue, you can pick a handle from your list.

The app and your PDS handle sign-in and authorization. You never enter your password into atpassport.

[Apps](/directory) lists verified domains whose owners chose to be listed. To integrate atpassport, see the [developer guide](/developers/guide).

# Two Ways to Use atpassport

This service can be used in two ways: "atpassport Integration" by developers and "Browser Extension" by users.

We have also prepared a sharing feature to help you share your list of handles across multiple devices and browsers. The browser extension also automatically syncs with the browser you are using.

| | atpassport Integration | Browser Extension |
| :--- | :--- | :--- |
| Overview | Developers integrate features into their app | Users install into their browser |
| Availability | Only on supported apps | Works even without atpassport integration |
| Benefits | Seamless login experience | 1-tap handle input anywhere |
| Main Method | App-side development | [Chrome Web Store](https://chrome.google.com/webstore/detail/ollhnghmplgpoebaceomdaigpkihpfkn) / [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/atpassport/) |

1. atpassport Integration

   Allows for a "atpassport Login" button. While this site only provides the functionality to return the handle back to each app, depending on the app's implementation, a seamless OAuth authentication flow can be achieved.

2. Browser Extension

   Chrome and Firefox versions of the extension are available on the [Chrome Web Store](https://chrome.google.com/webstore/detail/ollhnghmplgpoebaceomdaigpkihpfkn) and [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/atpassport/) so that it can be used even in apps that do not yet support atpassport. This extension assists only with handle input, much like a password manager app.

# How to Use

In either pattern, you must first register your handle on this site.

## Registering a Handle
1. Go to [My handles](/handles).
2. Enter your handle (for additional handles, tap "Add Handle" first).
3. On your first handle, check the Terms of Service and Privacy Policy, then turn on the checkbox.
4. Tap "Register a handle to get started" ("Add" for additional handles).

If you have multiple handles, please repeat the above steps. Once registration is complete, you will no longer need to manually enter your handle in browser extensions or integrated apps.

Please note that the maximum number of registered handles is 15; you cannot register more than that.

## Express Pass

When continuing to a verified app, you can skip the handle selection screen and automatically proceed with your chosen handle.

1. Go to [My handles](/handles) (the setting appears when at least one handle is registered).
2. Turn on the "Express Pass" switch.
3. If you have multiple handles, select the "Target handle". You can also adjust the "Redirect delay" (Normal 2s / Long 4s).

Express Pass **only skips choosing which handle to use**. Signing in and granting permissions still happen normally between the destination app and your PDS.

* It only runs for apps whose domain ownership is verified. Unverified domains and `localhost` still show the handle chooser.
* Selecting "Cancel Express Pass" on the brief departure screen cancels auto-selection and returns you to your handle list (hovering over the button pauses the countdown).

## Share with Other Devices

After syncing, both browsers use the same list. This replaces the destination browser’s list without merging it. Adding or deleting a handle affects both devices.

1. Open [My handles](/handles) on the source device and select “Share with Other Devices”.
2. Scan the QR code or open the sharing link on your other device.
3. Review the prompt and select “Sync with source device”.

Each link works once and expires after five minutes. Only share it with your own devices.

## Installing the Browser Extension

The browser extension is currently available for Chrome and Firefox.

1. Access the [Chrome Web Store](https://chrome.google.com/webstore/detail/ollhnghmplgpoebaceomdaigpkihpfkn) or [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/atpassport/).
2. Click the "Add to Chrome" or "Add to Firefox" button.
3. Follow the browser's instructions to complete the installation.

In each application, use it as follows:

1. On the screen where you enter your handle, tap the atpassport extension.
2. Tap the handle you wish to enter.
3. Depending on the web app, the handle may be entered directly. If the atpassport extension cannot recognize the handle input field, it will be copied to your clipboard, so please paste it yourself.

## Updating Metadata

If you change your handle or move your PDS, you will need to "Update Metadata."

1. Go to [My handles](/handles).
2. Tap the three-dot menu icon next to the handle you want to update.
3. Tap "Update Metadata."

---

# For Developers
Developers can integrate atpassport directly into an atproto app, or make a login form easier for the atpassport browser extension to detect.

For implementation details, callback parameters, client library usage, domain verification, and extension field attributes, see [Implement atpassport in an atproto app](/developers/guide).

# Frequently Asked Questions (FAQ)

### Q: Is it free to use?
A: Yes, atpassport is completely free to use. There are no ads or additional charges.

### Q: Is it secure and private?
A: atpassport stores your handle, DID and PDS address. Your password stays with your PDS.

### Q: Is there a limit to the number of handles I can register?
A: You can register up to 15 handles per session.

### Q: What happens to my data if I don't use the service for a long time?
A: Based on our Terms of Service, handle information that hasn't been used for 365 days will be deleted without prior notice.

### Q: Can I sync my registered handles across multiple devices?
A: Yes. By using the 'Share with Other Devices' feature, you can sync your handle list with other browsers or devices via QR code or URL.

### Q: What are the benefits of registering a domain in the Developer Portal?
A: By verifying domain ownership through the Developer Portal, you can remove warnings for that specific domain.

### Q: How do the browser extension and integrated apps work together?
A: atpassport is designed as an ecosystem. Once you register your handles on this site, you can log in with a single button in supported apps. In unsupported apps, the browser extension allows you to input those same handles with one tap. In both cases, your registration connects your experience seamlessly across multiple apps.

### Q: What should I do if I change my handle or move to a different PDS?
A: If your handle string changes or you move to a different PDS (server), you need to perform a 'Metadata Update.' Open the menu next to the handle in My handles and tap 'Update Metadata.' This will reflect the new information in atpassport and ensure you can continue to log in correctly.

### Q: How can I delete my registered data?
A: You can delete individual handles at any time by tapping the three-dot menu next to the handle in My handles and selecting 'Delete'.

### Q: Does it support other social networks?
A: atpassport supports the atproto ecosystem.
