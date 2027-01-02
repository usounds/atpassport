# AGENTS.md

## E2E review server（populated 状態の実画面確認）

browser_check / reviewer が、E2E の基礎データが入った dev サーバーを人手なしで起動し、
populated 状態の画面を確認するための手順です。

### 前提

- production ビルドの `3115` は E2E データが入らないため、populated 状態の画面確認には使わない。
- Playwright 用の `3111` とも別ポートを使う。`3111` と `3115` は予約ポートとして拒否される。
- この手順は `E2E_TEST=true` かつ `NODE_ENV !== "production"` の dev サーバー専用。production では seed API は 404 を返す。

### 起動

リポジトリルートで実行する。

```sh
rtk pnpm --filter frontend e2e:review-server
```

同じ動作のエイリアス `rtk pnpm --filter frontend review-server` もある。
現行の `orca-workflow-guard` は reviewer などの非実装ロールに対して `e2e` を含むコマンドを拒否するため、
reviewer / browser_check はエイリアス `review-server` / `review-server:stop` を使う。

- `E2E_TEST=true`（`E2E_COVERAGE=false`）で `next dev` を起動し、HTTP 準備完了後にデタッチしてスクリプト自体は終了する。
- 既定ポートは `3001`。使用中なら空きポートを自動選択する。変更したい場合は `--port` オプションを指定する
  （例: `rtk pnpm --filter frontend review-server --port 3002`）。
- 注意: `E2E_REVIEW_PORT=3002 rtk pnpm --filter frontend review-server` のように環境変数をコマンド先頭に付ける形式は、
  現行の `orca-workflow-guard` が先頭トークン（`E2E_REVIEW_PORT=...` など）を `e2e` に一致させて拒否するため
  reviewer / browser_check では実行できない。`E2E_REVIEW_READY_TIMEOUT_MS=...` も同様。
  ポート変更には `--port` を使い、環境変数を使いたい場合は後述の `env` 形式の注意書きを参照する。
- 既に起動済みなら二重起動せず、既存の URL を再表示する（冪等）。
- 出力された以下の URL を控える（ポートは例）。
  - `Base URL: http://localhost:3001`
  - `Seed URL: http://localhost:3001/api/e2e/seed`
  - `Share URL: http://localhost:3001/ja/share/e2e-review-share-token`（Seed URL を開くと有効になる）
- ログと PID はリポジトリ直下の `ui-review/e2e-review-server/` に保存される
  （`server.log`、`server.pid`、`server.json`）。

### 基礎データ投入

1. 出力された `Seed URL` を Orca ブラウザで開く。
2. セッション Cookie が無ければ発行され、以下のデータが冪等に投入されて `/ja/handles` へリダイレクトする。
   - ハンドル2件: `@bsky.app`（`did:plc:z72i7hdynmk6r22z27h6tvur`）と `@jay.bsky.social`（`did:plc:jay`）
   - エクスプレスパス: 有効、対象ハンドル `@jay.bsky.social`
   - 共有トークン: `e2e-review-share-token`（`/ja/share/e2e-review-share-token` で共有フローを確認できる。有効期限24時間。Seed URL を開き直すと再作成される）
3. 同じブラウザ・同じオリジンで、出力された `Base URL` を使って画面確認する。
4. 既存の in-memory DB と verified domains シード（`rich-catalog.example` 等）も `E2E_TEST=true` により利用できる。
   `/ja/directory` などで populated 状態を確認できる。

### 停止

確認が終わったら必ず停止する。

```sh
rtk pnpm --filter frontend e2e:review-server:stop
```

エイリアス `rtk pnpm --filter frontend review-server:stop` も同じ動作。

- このスクリプトが起動したサーバーだけを停止する。production の `3115` や他のプロセスは停止しない。
- 状態ファイルが残っている場合も安全に整理し、PID が別プロセスに再利用されている場合は停止しない。

### reviewer / browser_check の権限設定

reviewer（および browser_check を実行するエージェント）の `opencode.json` には、以下の shell 許可パターンの追加が必要。
`rtk` を付けない場合も同様に追加する。

```json
{ "action": "shell", "resource": "rtk pnpm --filter frontend e2e:review-server", "effect": "allow" },
{ "action": "shell", "resource": "rtk pnpm --filter frontend e2e:review-server *", "effect": "allow" },
{ "action": "shell", "resource": "rtk pnpm --filter frontend e2e:review-server:stop", "effect": "allow" },
{ "action": "shell", "resource": "rtk pnpm --filter frontend e2e:review-server:stop *", "effect": "allow" },
{ "action": "shell", "resource": "rtk pnpm --filter frontend review-server", "effect": "allow" },
{ "action": "shell", "resource": "rtk pnpm --filter frontend review-server *", "effect": "allow" },
{ "action": "shell", "resource": "rtk pnpm --filter frontend review-server:stop", "effect": "allow" },
{ "action": "shell", "resource": "rtk pnpm --filter frontend review-server:stop *", "effect": "allow" },
{ "action": "shell", "resource": "pnpm --filter frontend e2e:review-server", "effect": "allow" },
{ "action": "shell", "resource": "pnpm --filter frontend e2e:review-server *", "effect": "allow" },
{ "action": "shell", "resource": "pnpm --filter frontend e2e:review-server:stop", "effect": "allow" },
{ "action": "shell", "resource": "pnpm --filter frontend e2e:review-server:stop *", "effect": "allow" },
{ "action": "shell", "resource": "pnpm --filter frontend review-server", "effect": "allow" },
{ "action": "shell", "resource": "pnpm --filter frontend review-server *", "effect": "allow" },
{ "action": "shell", "resource": "pnpm --filter frontend review-server:stop", "effect": "allow" },
{ "action": "shell", "resource": "pnpm --filter frontend review-server:stop *", "effect": "allow" }
```

`--port` などの引数付き起動は、一覧の `review-server *` / `review-server:stop *` 許可パターンで許可される。

`E2E_REVIEW_PORT=...` や `E2E_REVIEW_READY_TIMEOUT_MS=...` をコマンド先頭に付ける形式は、現行の `orca-workflow-guard` に
先頭トークンが `e2e` として拒否されるため、許可パターンを追加しても reviewer / browser_check では実行できない。
環境変数で調整したい場合は `env E2E_REVIEW_PORT=3002 rtk pnpm --filter frontend review-server` のように `env` を先頭に付け、
対応する許可パターン（例: `env E2E_REVIEW_PORT=* rtk pnpm --filter frontend review-server`）を別途追加する必要がある。
通常のポート変更には `--port` を使うこと。
