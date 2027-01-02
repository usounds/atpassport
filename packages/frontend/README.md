# atpassport Frontend

This is the frontend for atpassport, built with Next.js.

## User flows

- `/{locale}/handles` lists saved handles. Append `?register=1` to open registration.
- `/{locale}/add?handle=alice.bsky.social` confirms a handle and returns to the list when no callback is supplied.
- `/{locale}/directory` shows verified domains that opted into the public app list.
- `/{locale}/share/{token}` asks for confirmation before replacing the destination session. Sharing links expire after five minutes and can be used once.

## Getting Started

### Prerequisites

- Node.js and `pnpm` installed.

### Local Development

To run the development server locally (using an in-memory stub for DynamoDB):

1.  **Set the required secrets:**
    Before the first run, create a `.env.local` file and set the required secrets.
    ```bash
    SESSION_SECRET=a-very-secret-key-at-least-32-chars-long
    NEXT_SERVER_ACTIONS_ENCRYPTION_KEY=<output-of-openssl-rand-base64-32>
    ```

2.  **Install dependencies:**
    ```bash
    pnpm install
    ```

3.  **Run Dev Server:**
    ```bash
    pnpm run dev
    ```
    This will start the Next.js dev server. By default, it uses an in-memory stub for DynamoDB, so no AWS setup is required for basic local testing.

## Environment Variables

The project uses `.env.local` for local-only configuration.

- `SESSION_SECRET`: Secret key for session/cookie encryption (at least 32 characters).
- `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY`: Fixed encryption key for Next.js Server Actions. Generate it with `openssl rand -base64 32`, then use the same value across builds and running instances.

For SST deployments, set `NextServerActionsEncryptionKey` once per stage before deploying.
