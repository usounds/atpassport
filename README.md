# atpassport

atpassport is a handle manager designed to assist users in managing their handles within the atproto ecosystem.

*For the Japanese documentation, please see [README_ja.md](./README_ja.md).*

## Getting started

Save up to 15 handles in [My handles](https://atpassport.net/en/handles). Choose “Sign in with atpassport” in a supported app and select a handle. The app and your PDS complete authentication.

Use “Share with Other Devices” to use the same list on another device. Syncing replaces the list in the destination browser. See [How it works](https://atpassport.net/en/about).

## Features

- **UUID-based Session Management**: Multiple DIDs can be linked to a single browser session (UUID).
- **Signed Cookies**: Secure session cookies (`HttpOnly`, `Secure`) to prevent tampering.
- **FedCM Handle Assist**: Browser-native handle selection for supported clients. Returned values are input hints only; authentication must be completed with atproto OAuth.
- **Multilingual Support (i18n)**: Support for English, Japanese, Portuguese, German, French, and Spanish.
- **Mantine UI**: Modern user interface for handle management.

## Directory Structure

- `/packages/frontend`: The main application built with Next.js (App Router). See [packages/frontend/README.md](./packages/frontend/README.md) for setup and build instructions.
- `/packages/atpassport-client`: A client library for external applications.
- `/packages/atpassport-extension`: Browser extension for Chrome and Firefox.

## Contributing
Contributions are welcome! Please see [CONTRIBUTING.md](./CONTRIBUTING.md) for guidelines on how to report bugs, suggest features, and contribute code or translations.

## License

MIT
