<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## E2E review server（populated 状態の確認）

- populated 状態の実画面確認では production の `3115` を使わず、リポジトリ直下の `AGENTS.md` の「E2E review server」手順に従う。
- 起動: リポジトリルートで `rtk pnpm --filter frontend e2e:review-server`（`e2e` を含むコマンドが作業フェーズのガードで拒否される場合はエイリアス `review-server`）
- 出力された Seed URL を Orca ブラウザで開いて基礎データを投入し、表示された Base URL で確認する。
- 停止: `rtk pnpm --filter frontend e2e:review-server:stop`（エイリアス `review-server:stop`）
- 詳細と reviewer の `opencode.json` に必要な許可パターンはルートの `AGENTS.md` を参照。
