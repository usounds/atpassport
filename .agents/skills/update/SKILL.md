---
name: update
description: モノレポ全体（ルートおよび packages/* 配下）のパッケージ更新、pnpm audit（脆弱性・deprecations）・pnpm peers check・GitHub (gh) アラートの全件対応、および lint・型チェック・ビルド・単体テスト・E2E テストの正常終了までを柔軟に管理します。パッケージ更新、脆弱性・非推奨・peer 警告修正、pnpm audit / gh アラート対応、または /update が指示されたときに使用します。
---

# Update & Security Skill

このスキルは、AtPassport モノレポ全体（ルートおよび `packages/*` 配下）のパッケージ更新、脆弱性・GitHub アラートの全件対応、および各種テスト・E2E の正常終了までを、状況に応じて柔軟に実行・管理します。

> [!IMPORTANT]
> **スキル編集 vs スキル実行の判別**:
> ユーザーが「スキルを作って / 更新して / 改善して」と依頼した場合は、このドキュメント（または関連スクリプト）の編集のみを行い、パッケージ更新コマンドを実行しないでください。実際に更新・アラート対応・検証を行う依頼（例: `/update`、パッケージ更新の実行指示）を受けた場合のみ、以下のワークフローを実行してください。

## 実行方針（融通を利かせるための原則）

1. **スコープの柔軟性**:
   - 指示に応じて、モノレポ全体（ルート + `packages/*` すべて）または特定パッケージ（例: `packages/frontend` (`frontend`)、`packages/atpassport-client` (`@atpassport/client`)、`packages/atpassport-extension` (`atpassport-extension`)、ルートのみ）を対象とする。
   - `packages/*` の構成はハードコードせず、実行時にルートの `package.json`・`pnpm-workspace.yaml`・各パッケージ配下の `package.json` を動的に確認する。
2. **未コミット変更の保護**:
   - 未コミットの変更があっても**自動では中断しない**。先に `git status` / `git diff --stat` で既存の差分を把握し、それを上書き・破棄せず維持したまま作業する。
   - ユーザーの明示的な指示がない限り、`git commit` や `git push` は行わない。
3. **自力復旧を優先した継続**:
   - 依存関係の更新に伴う軽微な破壊的変更（型エラー、Lint エラー、古い `pnpm-workspace.yaml` の `overrides` 残存、テスト修正、Playwright ブラウザ未導入等）で即停止せず、原因を調査してプロジェクト規約（既存 UI・スタイルの維持、`any` 禁止等）の範囲内で修正し、再検証する。
   - 大きな設計変更・UI 変更が必要な場合、または認証・シークレット操作・環境制約で自力解消できない場合のみ停止してユーザーに報告する。
4. **実行環境への配慮**:
   - ネットワークやホーム設定（`~/.config/gh`、`~/.npmrc`、`pnpm` ストア/設定、Next.js ビルド等）へのアクセスがサンドボックスで制限される場合は、環境の実行ルールに従って必要最小限のコマンドのみ権限付きで実行する。

---

## ワークフロー

### 1. 事前確認と対象検出（自動実行）
プロジェクトルートで以下を確認し、作業範囲と現状を把握します。

1. **変更状態の記録**:
   - `git status` および `git diff --stat` を実行し、開始時点の未コミット変更を把握する（以降、既存差分は保持する）。
2. **ワークスペースとパッケージの検出**:
   - ルートの `package.json`、`pnpm-workspace.yaml`、および `packages/*` 配下を確認する。
   - 各 `packages/*` について、`package.json` の `scripts.update` 有無や除外設定（`-x ...`）、ビルド/Lint/型チェック/テスト/E2E スクリプト、およびワークスペース間の依存関係（`frontend` が `@atpassport/client` (`workspace:*`) に依存している点等）を把握する。
3. **現状のベースライン確認（推奨）**:
   - `pnpm -r outdated` およびルートの `pnpm outdated`（更新候補）
   - `pnpm audit`（脆弱性）
   - `pnpm audit deprecations`（非推奨パッケージ。1件以上あると終了コード 1 になるため、新規増分の切り分けに使う）
   - `pnpm peers check`（peer dependency 不整合。1件以上あると終了コード 1 になるため、出力や `--json` で中身を確認する）

---

### 2. パッケージのアップデート（ルート / 各 `packages/*` 対応）
対象範囲に応じて、ルートおよび各 `packages/*` の更新を柔軟に組み合わせて実行します。

1. **pnpm ワークスペースの更新**:
   - **モノレポ全体を更新する場合**:
     1. 各パッケージの `update` スクリプト（`ncu` 等）をロックファイル競合を避けて順次実行する:
        - `pnpm -r --workspace-concurrency=1 run update`（ルートの `pnpm run update` でも可。各パッケージの `update` スクリプト内で `pnpm install` が実行されるため、並列実行によるロック競合を避ける）
        - ※ `update` スクリプトが無いパッケージがあってもエラーにしない（`pnpm -r` は未定義スクリプトをスキップする）。
     2. 続けて、ルート（`devDependencies`）および `update` スクリプトを持たないパッケージ・推移的依存も含めて最新化するため、ルートで `pnpm update` および `pnpm -r update` を実行する（ルートの `devDependencies` をメジャー更新する場合は `pnpm exec ncu -u` + `pnpm install` を検討し、`typescript` 等の固定方針に注意する）。
   - **特定パッケージのみ更新する場合**:
     - `scripts.update` が定義されている場合: `pnpm --filter <package_name> run update`（または対象ディレクトリで `pnpm run update`）
     - `scripts.update` が無い場合、またはセマンティックバージョニング範囲内の更新を行う場合: `pnpm --filter <package_name> update`
   - **ルートのみ更新する場合**:
     - ルートで `pnpm update`（必要に応じて `pnpm exec ncu -u` + `pnpm install`）を実行する。
2. **`pnpm-workspace.yaml` と除外設定・セキュリティ制約の調整**:
   - 各パッケージの `scripts.update` に含まれる意図的な除外設定（例: `frontend` の `-x eslint,typescript,vitest,@vitest/coverage-v8`、`@atpassport/client` の `-x eslint`、`atpassport-extension` の `-x eslint,typescript`）やバージョン固定（例: `frontend` の `next-intl`、`react`/`react-dom`、`get-nonce`、`eslint-config-next` 等）を尊重する。
   - `pnpm-lock.yaml` はルート単一管理のため、特定パッケージのみを更新した場合もワークスペース全体への影響（型・ビルド・テスト）を意識する。
   - 更新後、`pnpm -r outdated` を確認する:
     - `pnpm-workspace.yaml` の `overrides` に残った**古いピン留め**（例: `package.json` 側や新規依存がより新しいのに `overrides` が古いバージョンを固定しているケース）が更新を妨げている場合は、依存元を `pnpm why <pkg>` で確認した上で古い override の削除・引き上げを行う。
     - 意図的な override（例: `'@devicefarmer/adbkit>node-forge': '-'`、互換性や脆弱性対応のために指定された `react` / `@types/react` / `vite` / `vitest` / `picomatch` やスコープ付き override 等）は整合検証付きで維持する。
   - `pnpm-workspace.yaml` の `blockExoticSubdeps: true`、`trustPolicy: no-downgrade`、`minimumReleaseAge: 10080`（7日間）に留意する:
     - `minimumReleaseAge` により直近リリースの必要なセキュリティ修正・更新がブロックされた場合は、リリース妥当性を確認した上で `minimumReleaseAgeExclude` にピン留め形式で追記するか、見送りを判断する（セキュリティポリシー自体は安易に緩和しない）。
3. **ビルド依存順・Lexicon・SST・WXT 設定整合性（必要時）**:
   - **ワークスペース依存順**: `frontend` は `@atpassport/client`（`workspace:*`）をバンドル/トランスパイルするため、以降の検証・ビルドの前に `pnpm --filter "@atpassport/client" build` を実行する。
   - **Lexicon**: `@atcute/*` 等の AT Protocol 関連パッケージを更新した場合は、`lex.config.js`（出力先: `packages/frontend/src/lexicons/`）に基づき `pnpm exec lex-cli` の動作や生成物の型整合を確認する。
   - **SST / OpenNext**: `sst` や `next` を更新した場合は、`packages/frontend/sst.config.ts` の `openNextVersion` 指定やランタイム設定（`nodejs.version` 等）との整合も確認する。
   - **WXT（ブラウザ拡張機能）**: `wxt` や `@wxt-dev/*` を更新した場合は、`packages/atpassport-extension` の `postinstall`（`wxt prepare`）や `wxt.config.ts` に基づくマニフェスト生成・`compile`（`tsc --noEmit`）に問題がないか確認する。

---

### 3. `pnpm audit` と GitHub (`gh`) アラートの全件対応

#### 3-1. `pnpm audit` の解消
1. ルートで `pnpm audit` を実行し、モノレポ全体の脆弱性を確認する（詳細調査時は `pnpm audit --json`）。
2. 脆弱性が検出された場合、以下の順で組み合わせて**すべて解消**する:
   - `pnpm audit --fix=update` を優先して試行し、ロックファイル再解決だけで直せるものを解消する（不要な `overrides` 増加を防ぐ）。
   - 解決しないものは原因パッケージ・親パッケージの個別更新（`pnpm up <pkg>` / `pnpm --filter <scope> update <pkg>`）を試行する。
   - `pnpm why <pkg>` で依存経路を特定し、親更新で直らない推移的依存のみ `pnpm audit --fix`（`--fix=override`）または `pnpm-workspace.yaml` の `overrides` 手動調整で修正済みバージョン以上へ引き上げ、`pnpm install` を再実行する（既存のバージョン範囲付き override や `'-'` 指定は維持する）。
3. `pnpm audit` を再実行し、`No known vulnerabilities found` を確認する（上流パッチが存在しない開発専用・誤検知等で解消不能な場合のみ、詳細と影響範囲を明確に記録する）。

#### 3-2. 非推奨パッケージ（`deprecations`）と Peer Dependency（`peers check`）の解消
`pnpm install` 時に `deprecated` や `peer dependency has issues` の警告が出る場合、以下で検知・解消する。

1. **非推奨パッケージ対応（`pnpm audit deprecations`）**:
   - `pnpm audit deprecations`（詳細確認時は `pnpm audit deprecations --json`、影響区分確認時は `--prod` / `--dev`）を実行し、警告対象のパッケージとバージョンを確認する（検出時は終了コード 1）。
   - `pnpm why <pkg>` で依存元を特定し、以下の順で解消を試みる:
     1. 直接依存が原因なら、推奨代替または非推奨解消済みの新しい版へ更新する。
     2. 推移的依存が原因なら、親パッケージを更新して新しい依存へ切り替わるか試す。
     3. 親更新で解消せず安全に置換可能なもののみ、`pnpm-workspace.yaml` の `overrides` 調整を検討する（内部パス非互換等で安全に置き換えられない場合は、破壊的な override や削除を無理に行わず、`--prod`/`--dev` の影響区分と残留理由を完了報告に明記する）。
   - 対応後に `pnpm audit deprecations` を再実行し、`No deprecated packages found`（またはベースラインからの新規悪化なし＋残留理由の確定）を確認する。
2. **Peer Dependency 不整合対応（`pnpm peers check`）**:
   - `pnpm peers check`（詳細確認時は `pnpm peers check --json`）を実行し、未充足・競合している peer 依存を特定する（検出時は終了コード 1）。
   - 以下の順で原因を確認・解消する（同一パッケージの更新→不整合→戻しの往復は 1 サイクルまでとし、無限ループを避ける）:
     1. `pnpm-workspace.yaml` の古い `overrides` が更新を阻害して不整合を起こしていないか確認し、不要なピン留めを削除・引き上げする（例: `react` / `@types/react` / `vite` / `vitest` のバージョン不整合など）。またバージョン付き override セレクタが依存側の更新で外れていないか確認する。
     2. 親パッケージと要求先パッケージのバージョンを、双方の互換範囲に収まるよう揃える（例: `eslint` v9 と `eslint-config-next` / `typescript-eslint`、`typescript` と各ツールチェーンの組み合わせ）。親側が未対応の先行メジャー更新で衝突する場合は、無理な `overrides` ではなく該当パッケージの更新を見送る。
     3. プラグイン側が新メジャー未宣言なだけで実行互換がある場合は、影響範囲を限定した `overrides` と実動作検証（lint / build / test）の両立を維持する。互換性のないバージョンを無理に override して警告だけを消してはならない。
   - `pnpm install` 後に `pnpm peers check` を再実行し、`No peer dependency issues found` を確認する。

#### 3-3. GitHub (`gh`) アラートの全件確認・対応
`gh api` を用い、デフォルトの 30 件上限で見落とさないよう**必ず `?state=open` と `--paginate` を併用**して全件を確認する。

1. **アラートと関連 PR の一括取得**:
   - **Dependabot alerts**:
     `gh api --paginate "repos/:owner/:repo/dependabot/alerts?state=open"`
   - **Code scanning (CodeQL / Semgrep / Trivy / zizmor) alerts**:
     `gh api --paginate "repos/:owner/:repo/code-scanning/alerts?state=open"`
   - **Secret scanning alerts**:
     `gh api --paginate "repos/:owner/:repo/secret-scanning/alerts?state=open"`
   - **オープンな Dependabot PR / セキュリティ PR**:
     `gh pr list --state open`
2. **種別ごとの対応**:
   - **Dependabot alerts**: 対象マニフェスト（`pnpm-lock.yaml`、`packages/*/package.json`、`.github/workflows/*.yml` 等）と `first_patched_version` を確認し、パッケージ更新・`overrides`・Actions バージョン更新等で修正済みバージョン以上へ更新する。なお `.github/workflows/*.yml` を更新する際は、`.github/zizmor.yml` の規約に従いコミット SHA によるハッシュピン留め（`# vX.Y.Z` コメント併記）を維持する。
   - **Code scanning alerts**: 指摘ファイル・行・ルールを確認し、プロジェクト規約（既存 UI の維持、`any` 回避等）を守って修正する（現ブランチで既に解消済みの場合はその旨を確認）。
   - **Secret scanning alerts**: キーのローテーションや履歴改変は破壊的・環境依存のため自動実行せず、ただちに詳細をユーザーへ報告して対応を仰ぐ。
3. **再確認**:
   - ローカルで解消可能なすべてのアラートに対応したことを確認する（デフォルトブランチへの push / マージ後の再スキャンで GitHub 上のステータスがクローズされるものについては、ローカル修正済みである旨を明記する）。
   - 環境上 `gh` の認証やネットワークアクセスが利用できない場合は、「確認済み（0件）」と誤認させず**「未確認」と理由を明記**し、他のローカル確認を完遂する。

---

### 4. Lint・型チェック・ビルド・テスト・E2E の全件検証（正常終了まで対応）

更新およびアラート修正が完了したら、CI（`.github/workflows/lint.yml` 等）と同等の検証を**対象範囲および影響範囲（全体更新時はすべて）**に対して実行し、すべて正常終了させます。

#### 検証コマンド一覧（ルートから実行）
- **共通 / ワークスペース**:
  - `pnpm peers check`
  - `pnpm --filter "@atpassport/client" build`（`frontend` の検証・ビルド前に実行）
- **Client Library (`packages/atpassport-client`)**:
  - `pnpm --filter "@atpassport/client" lint`
  - `pnpm --filter "@atpassport/client" typecheck`
  - `pnpm --filter "@atpassport/client" test`
  - `pnpm --filter "@atpassport/client" build`
- **Frontend (`packages/frontend`)**:
  - `pnpm --filter frontend lint`
  - `pnpm --filter frontend exec tsc --noEmit`
  - `pnpm --filter frontend test`
  - `pnpm --filter frontend build`（ローカル環境制約でビルドできない場合は権限設定・環境変数を確認して実行）
  - **E2E テスト**（`playwright.config.ts` はデフォルトで port `3001` を使用。CI `.github/workflows/lint.yml` と同様に環境変数を明示）:
    - `SESSION_SECRET="dummy_secret_for_testing_purposes_only" NODE_ENV=development E2E_TEST=true pnpm --filter frontend test:e2e --project=chromium`
    - `SESSION_SECRET="dummy_secret_for_testing_purposes_only" NODE_ENV=development E2E_TEST=true pnpm --filter frontend test:e2e --project="Mobile Safari"`
    - 全体更新時や必要に応じた追加検証（`firefox` / `webkit` / `Mobile Chrome` を含む全プロジェクト網羅）:
      - `SESSION_SECRET="dummy_secret_for_testing_purposes_only" NODE_ENV=development E2E_TEST=true pnpm --filter frontend test:e2e`
- **Browser Extension (`packages/atpassport-extension`)**:
  - `pnpm --filter atpassport-extension lint`
  - `pnpm --filter atpassport-extension compile`
  - `pnpm --filter atpassport-extension test`
  - `pnpm --filter atpassport-extension build`
  - **E2E テスト**:
    - `pnpm --filter atpassport-extension test:e2e --project=chromium`（Linux/CI 等で X サーバが無い場合は `xvfb-run --auto-servernum` を併用）

#### 失敗時の柔軟な対処
- Lint・型・テスト・ビルドエラーが発生した場合、即座に諦めずエラー内容を確認し、API 変更への追従、互換性のある `overrides` 調整、Playwright ブラウザ未導入時の `pnpm --filter frontend exec playwright install chromium webkit` / `pnpm --filter atpassport-extension exec playwright install chromium` 等で解決してから再実行する。
- UI/デザインの変更や仕様判断を伴う修正が必要な場合のみ、変更前にユーザーへ確認する。

---

### 5. 完了報告
すべての処理が正常終了した後、以下を簡潔に報告します。
- 更新されたパッケージ・ファイルの一覧（`git diff --stat` や各マニフェストの変更点、見送った更新とその理由）
- `pnpm audit`・`pnpm audit deprecations`・`pnpm peers check` および `gh` 各アラート（Dependabot / Code Scanning / Secret Scanning / Open PR）の確認・対応結果
- 実行したすべての検証（lint / typecheck / build / unit test / E2E 等）の結果と正常終了した範囲
