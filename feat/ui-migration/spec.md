# Mantine → shadcn/ui 移行計画

- 管理場所: `feat/ui-migration/spec.md`
- 作成日: 2026-12-31
- 最終更新: 2026-12-31
- 状態: Phase 0（進行中）

> このファイルでフェーズとタスクを管理する。タスク完了時はチェックボックスを更新する。

## 1. 決定事項（承認済み）

| 項目 | 決定 |
| --- | --- |
| 移行先 | shadcn/ui（Tailwind CSS v4 + shadcn CLI v4） |
| 見た目 | shadcn/ui 標準ルックへ刷新（Mantine の 1:1 再現はしない）。機能・情報構造・a11y・i18n は維持し、ブランドカラー（passportNavy 等）とコントラスト要件はトークンで引き継ぐ |
| 移行方式 | 段階共存。Mantine と Tailwind/shadcn を一時共存させ、Phase 5 で Mantine を撤去 |
| ダークモード設定 | 旧 localStorage キー `mantine-color-scheme-value` は引き継がずリセット。next-themes 既定の `theme` キーで再保存 |
| 通知 | `@mantine/notifications` を直接 sonner へ置換（互換ラッパーは作らない） |
| アイコン | `@tabler/icons-react` を継続。shadcn 内部の `lucide-react` は併用 |
| スコープ外 | ビジネスロジック、API、DB、認証、i18n メッセージ内容の変更 |

## 2. 運用ルール

1. 各フェーズ: ui-designer がデザイン設計 → ui-implementer が実装 → ui-designer がレビュー。REVISE は最大2ラウンド。重大な残課題はユーザーに報告。
2. ロジックに触れる変更（ThemeProvider、hooks、通知置換、CSP、テスト基盤）は独立コードレビュー（reviewer、高リスクは expert-reviewer）を通す。デザインレビューとロジックレビューは別工程。
3. E2E はユーザーが UI 実装結果を承認するまで実行・更新しない。承認後に E2E を委譲する。承認前の報告は「UI確認待ち・E2E未実施」とする。
4. 既存の未コミット変更を消去・stash・commit・reset しない。移行着手前に既存変更を確定させ、同一ファイルの競合を避ける。
5. フェーズ完了時: 対象ユニットテスト（`pnpm --filter frontend test`）と lint（`pnpm --filter frontend lint`）を green にし、このファイルのチェックボックスと変更履歴を更新して報告する。build は最終フェーズと必要時に実行。
6. ビジネスロジック・API・DB・認証・i18n 文言は変更しない。UI の移行に必要なラッパー/hooks 変更は最小限に留め、独立レビュー対象とする。

## 3. 現状調査サマリ（2026-12-31 / HEAD 54ad899 / branch preview）

- 未コミット変更あり。移行対象と重複するファイル:
  - `packages/frontend/src/app/[locale]/directory/DirectoryClient.tsx`
  - `packages/frontend/src/app/[locale]/directory/Directory.module.css`
  - `packages/frontend/src/app/[locale]/directory/__tests__/DirectoryClient.test.tsx`
  - `packages/frontend/src/app/[locale]/directory/CategoryFilterPopover.tsx`（新規）
  - `packages/frontend/src/app/[locale]/directory/TagFilterPopover.tsx`（新規）
  - `packages/frontend/src/app/[locale]/developers/verify/DeveloperPortal.tsx`
  - `packages/frontend/src/app/[locale]/developers/verify/DomainList.tsx`
  - `packages/frontend/messages/*.json`
- Mantine 依存: `@mantine/core`, `@mantine/hooks`, `@mantine/notifications`, `@emotion/react`, `@emotion/styled`, `postcss-preset-mantine`, `postcss-simple-vars`, `get-nonce`（Mantine の nonce 専用）
- `@mantine` を import するファイル: 60（テスト関連 14 を含む）
- `--mantine-*` CSS 変数参照: 190 箇所（`globals.css`、CSS Modules 8 ファイル、TSX インライン）
- 使用コンポーネント: Modal, Drawer, Menu, Popover, Tooltip, Stepper, MultiSelect, LoadingOverlay, SegmentedControl, Tabs, Accordion, Table, Select, Switch, Checkbox, Skeleton, Loader, Badge, Card, Avatar, Alert, CopyButton, Code, VisuallyHidden, SimpleGrid ほか
- ダークモード: `<html data-mantine-color-scheme>` + localStorage `mantine-color-scheme-value` + `useMantineColorScheme`。CSS Modules の `light-dark()` が `color-scheme` に依存
- 通知: `notifications.show/update` が 57 呼び出し（loading 状態、色、タイトル使用）
- CSP: `style-src` に nonce、`MantineScript`（`ColorSchemeScript`）と `get-nonce` で管理
- Tailwind は未導入。`lucide-react` は既存依存、`@tabler/icons-react` は多数使用
- テスト: vitest + jsdom、`src/test/utils.tsx` が `MantineProvider`、Mantine のモックが多数
- E2E: `theme.spec.ts`, `mobile.spec.ts`, `basic.spec.ts`, `developers.spec.ts`, `a11y.spec.ts` が Mantine の属性・localStorage に依存

## 4. 技術方針

### 4.1 依存・設定
- 追加: `tailwindcss` v4, `@tailwindcss/postcss`, `shadcn`（CLI v4）, `next-themes`, `sonner`（Radix 等は `shadcn add` 経由）
- `components.json`: `@/components/ui` に配置、`src/lib/utils.ts`（`cn`）
- `postcss.config.mjs`: 共存中は Mantine preset と Tailwind を併記
- 共存中は Tailwind preflight を無効化（`tailwindcss/theme.css` + `tailwindcss/utilities.css` のみ読み込み）し、Mantine への影響を回避。Mantine 撤去後に preflight を有効化
- Tailwind utilities は cascade layer に入るため、unlayered の既存 CSS（globals.css / CSS Modules）より優先度が低い。既存 CSS と重なる箇所は移行時に整理する

### 4.2 テーマ・ダークモード
- `next-themes` の `attribute="class"` で `<html class="dark">` を付与
- `globals.css` に `@custom-variant dark (&:is(.dark *));` と `:root.dark { color-scheme: dark; }` を追加（既存 `light-dark()` を維持）
- `[data-mantine-color-scheme='dark']` セレクタは `.dark` に置換
- ブランドトークン（`passportNavy` #193963、blue/orange のコントラスト調整値、dimmed 値、`--passport-ink` / `--passport-gold`）を shadcn の CSS 変数・`@theme inline` へ移植。詳細は ui-designer が確定
- 旧 localStorage 設定は引き継がない

### 4.3 CSS 変数・既存スタイル
- `--mantine-*` 参照は対象ページの移行時に shadcn トークン / Tailwind utility へ置換。Phase 5 で残存 0 を確認
- 対象: `globals.css`、CSS Modules 8 ファイル（`Header.module.css`, `ExtensionSection.module.css`, `AssociationList.module.css`, `PassportVisual.module.css`, `Directory.module.css`, `home.module.css`, `Portal.module.css`）、TSX インラインスタイル

### 4.4 通知・hooks
- 通知は sonner に直接置換。`notifications.show/update` の loading/色/タイトルは `toast.loading` + id、variant/className で表現
- `useDisclosure` → ローカル hook、`useDebouncedCallback` → ローカル hook

### 4.5 コンポーネント対応表

| Mantine | shadcn / 置換先 |
| --- | --- |
| Container / Box / Stack / Group / SimpleGrid | Tailwind の flex/grid + `max-w-* mx-auto` 等 |
| Text / Title / Anchor | `p` / 見出し + utility、`Link` |
| Button / ActionIcon / UnstyledButton | `Button`（size="icon" 含む）/ `button` |
| Modal | `Dialog` |
| Drawer | `Sheet` |
| Menu | `DropdownMenu` |
| Popover | `Popover` |
| Tooltip | `Tooltip` |
| TextInput / Textarea / Select | `Input` / `Textarea` / `Select`（Radix） |
| MultiSelect | `Command` + `Popover`（または独自 combobox） |
| Checkbox / Switch | `Checkbox` / `Switch` |
| SegmentedControl | `ToggleGroup` |
| Stepper | 独自コンポーネント |
| Alert / Table / Tabs / Accordion | `Alert` / `Table` / `Tabs` / `Accordion` |
| Card / Paper / Badge / Avatar | `Card` / `Badge` / `Avatar` |
| Skeleton / Loader | `Skeleton` / lucide spinner |
| LoadingOverlay | 独自オーバーレイ |
| Divider | `Separator` |
| Code / CopyButton | `code` / 独自 CopyButton |
| VisuallyHidden | `sr-only` / Radix VisuallyHidden |
| notifications | sonner `toast` + `Toaster` |
| useMantineColorScheme | `useTheme`（next-themes） |
| useDisclosure / useDebouncedCallback | ローカル hooks |

### 4.6 CSP
- next-themes の inline script に nonce を渡す
- Mantine 撤去後、`MantineScript` / `get-nonce` / Mantine 向け `style-src` nonce 記述を整理（`style-src-attr 'unsafe-inline'` はインラインスタイル残存に応じ見直し）

### 4.7 テスト
- `src/test/utils.tsx` の Provider を更新（共存中は Mantine + ThemeProvider）
- Mantine モック依存をやめ、ロール/テキスト中心のアサーションへ書き換え
- E2E は承認後に `.dark` / next-themes の localStorage キーへ更新（旧キーからの移行処理は不要）

## 5. フェーズ・タスクリスト

### Phase 0: 準備（着手条件）
- [x] 本計画ファイル `feat/ui-migration/spec.md` 作成
- [ ] 既存未コミット変更の確定（ユーザー側でコミット。重複ファイル: directory 系、developers/verify 系、messages/*.json）
- [ ] ベースライン確認: `pnpm --filter frontend test`, `pnpm --filter frontend lint`, `pnpm --filter frontend build`（E2E は承認まで実施しない）
- [ ] ui-designer: テーマ仕様（カラートークン、dark、タイポ、radius、spacing、ブランドカラー引き継ぎ）確定
- [ ] パイロット移行とトークン確定: 代表ページ（例: Header + about）を先行移行し、ビフォーアフターを確認してトークン（primary、radius、dark 配色、フォント）を確定する（ui-designer → ui-implementer → ui-designer レビュー → ユーザー確認）
- [ ] ui-designer: Phase 1・2 の移行デザイン仕様確定
- [ ] 残課題・ユーザー判断が必要な点の確認

### Phase 1: 基盤導入（共存開始・画面変化なし）
- [ ] 依存追加: `tailwindcss`, `@tailwindcss/postcss`, `next-themes`, `sonner`
- [ ] `postcss.config.mjs` に Tailwind を併記（Mantine preset は維持、preflight は無効）
- [ ] `npx shadcn@latest init`（`components.json`, `src/lib/utils.ts`, `src/components/ui`）
- [ ] `globals.css` に Tailwind 読み込み、`@custom-variant dark`、テーマ変数、`:root.dark { color-scheme: dark; }` を追加
- [ ] `ThemeProvider`（next-themes, `attribute="class"`）導入。共存中は Mantine の `data-mantine-color-scheme` を同期
- [ ] `Toaster`（sonner）を配置（Mantine `Notifications` は Phase 5 まで残す）
- [ ] `src/test/utils.tsx` の Provider 更新（共存中は MantineProvider と ThemeProvider の両方）
- [ ] provider 変更のロジックレビュー（reviewer）
- [ ] ui-designer レビュー、test / lint green、チェックリスト更新

### Phase 2: 共通コンポーネント・hooks・通知

#### 2-1 hooks
- [ ] `useDisclosure` → ローカル hook。対象: AuthAccountItem, ShareSection, AssociationItem
- [ ] `useDebouncedCallback` → ローカル hook。対象: RegisterForm
- [ ] hooks のロジックレビュー（reviewer）

#### 2-2 通知（直接 sonner へ置換）
- [ ] `notifications.show/update` を sonner へ置換（57 呼び出し）
  - 対象: `useHandleActions.ts`, `AuthSuggestedAccountItem.tsx`, `ExpressLoginSetting.tsx`, `AuthAccountList.tsx`, `AddHandleClient.tsx`, `DeveloperPortal.tsx`
  - loading → success/error の遷移は `toast.loading` + id で表現、色分けは variant/className で表現
- [ ] 通知関連テスト更新: `ExpressLoginSetting.test.tsx`, `AuthSuggestedAccountItem.test.tsx`, `useHandleActions.test.tsx`, `AddHandleClient.test.tsx`, `DeveloperPortal.test.tsx`
- [ ] 通知変更のロジックレビュー（reviewer）

#### 2-3 共通コンポーネント
- [ ] `CustomBadge`, `FirstUseNotice`, `CancelReturnLink`, `PassportBook`, `ExtensionSection`, `AssociationList`, `AssociationListClient`, `AssociationItem`（`AssociationList.module.css` 含む）
- [ ] `AuthAccountItem`, `AuthAccountList`, `AuthSuggestedAccountItem`, `RegisterForm`, `ExpressLoginSetting`
- [ ] `ShareModal`, `ShareSection`
- [ ] 対応テスト更新: `AssociationListClient.test.tsx`, `AssociationItem.test.tsx`, `AuthAccountItem.test.tsx`, `AuthAccountList.test.tsx`, `AuthSuggestedAccountItem.test.tsx`, `RegisterForm.test.tsx`, `ExpressLoginSetting.test.tsx`
- [ ] ui-designer レビュー（バッチごと）

### Phase 3: シェル
- [ ] `Header.tsx` / `Header.module.css`: Burger→Sheet, Menu→DropdownMenu, テーマ切替→next-themes、useDisclosure 置換
- [ ] `Footer.tsx`
- [ ] `error.tsx`, `not-found.tsx`, `global-error.tsx`（コメント整理含む）
- [ ] `layout.tsx` 周辺の Stack 等を Tailwind 化（MantineProvider・Mantine CSS・MantineScript は Phase 5 まで残す）
- [ ] `Header.test.tsx` 更新（テーマ切替テストを next-themes ベースへ）
- [ ] ui-designer レビュー、reviewer レビュー（テーマ切替）
- [ ] ユーザーUI確認（承認前は「UI確認待ち・E2E未実施」）

### Phase 4: ページ移行

#### 4-0 静的コンテンツページ
- [ ] home（`page.tsx`, `home.module.css`）
- [ ] about, terms, privacy, developers/guide
- [ ] example, developers/verify/mock-pds, authentication, share/[token]
- [ ] ui-designer レビュー、test / lint

#### 4-1 add / directory（既存未コミット変更の確定後に着手）
- [ ] add（`add/page.tsx`, `AddHandleClient.tsx`）
- [ ] directory（`page.tsx`, `DirectoryClient.tsx`, `Directory.module.css`, `CategoryFilterPopover.tsx`, `TagFilterPopover.tsx`, `ScreenshotGallery.tsx`, `[domain]/page.tsx`）
- [ ] テスト更新: `AddHandleClient.test.tsx`, `DirectoryClient.test.tsx`
- [ ] ui-designer レビュー、reviewer レビュー（フィルタ・通知の回帰確認）
- [ ] ユーザーUI確認

#### 4-2 developers/verify
- [ ] `DeveloperPortal.tsx`
- [ ] `DomainList.tsx`（MultiSelect→Command+Popover, LoadingOverlay 等）
- [ ] `VerifyDomainStepper.tsx`（Stepper→独自、CopyButton→独自）
- [ ] `PortalShell.tsx`, `PortalLoading.tsx`, `AppInfoSourceSelector.tsx`, `DeveloperLoginClient.tsx`, `Portal.module.css`
- [ ] `callback/page.tsx`, `callback/CallbackHandler.tsx`, `atpassport/callback/page.tsx`, `atpassport/callback/PassportCallbackHandler.tsx`
- [ ] テスト更新: `DeveloperPortal.test.tsx`
- [ ] ui-designer レビュー、reviewer レビュー（状態遷移・通知の回帰確認）
- [ ] ユーザーUI確認

### Phase 5: Mantine 撤去・検証
- [ ] `--mantine-*` 残存参照の置換（`globals.css` / CSS Modules 8 ファイル / TSX インライン）
- [ ] CSS Modules の `light-dark()` と `:root.dark { color-scheme: dark; }` の整合確認
- [ ] `layout.tsx` から MantineProvider / Mantine CSS import / `MantineScript` / `Notifications` を削除
- [ ] `MantineThemeProvider.tsx`, `MantineScript.tsx`, `MantineThemeProvider.test.tsx` 削除
- [ ] `src/lib/csp.ts` 更新（next-themes の inline script nonce、Mantine 向け style nonce / get-nonce 整理）
- [ ] 依存削除: `@mantine/core`, `@mantine/hooks`, `@mantine/notifications`, `@emotion/react`, `@emotion/styled`, `postcss-preset-mantine`, `postcss-simple-vars`, `get-nonce`
- [ ] `postcss.config.mjs` から Mantine preset を削除し、Tailwind preflight を有効化
- [ ] `grep -r "@mantine\|--mantine-\|mantine-color-scheme" packages/frontend` が 0 件
- [ ] E2E spec 更新（`e2e/theme.spec.ts`, `e2e/mobile.spec.ts`, `e2e/basic.spec.ts`, `e2e/developers.spec.ts`, `e2e/a11y.spec.ts`）※ユーザーUI承認後に実施
- [ ] `pnpm --filter frontend test`, `pnpm --filter frontend lint`, `pnpm --filter frontend build`
- [ ] E2E 実行（ユーザー承認後）
- [ ] ui-designer 最終レビュー、reviewer / expert-reviewer レビュー
- [ ] 最終報告

## 6. 既知のリスクと対策

| リスク | 対策 |
| --- | --- |
| 既存未コミット変更との衝突（directory, developers/verify） | Phase 0 で確定してから着手。同一ファイルは未コミット解消後にのみ移行 |
| Tailwind preflight と Mantine の共存崩れ | 共存中は preflight 無効。Phase 5 で有効化して全ページ確認 |
| unlayered 既存 CSS が Tailwind utilities より優先される | 移行時に既存 CSS との重複を整理。必要ならレイヤー設計を ui-designer が判断 |
| `light-dark()` と `color-scheme`、E2E の属性/localStorage 依存 | `:root.dark { color-scheme: dark; }` を維持。E2E は承認後更新 |
| CSP nonce とテーマスクリプト | next-themes に nonce を渡す。Mantine 撤去後に style-src を見直し |
| 通知 57 箇所の loading/update 意味論 | sonner の id + loading/success/error へ直接置換し、テストで回帰確認 |
| テスト 14 ファイルの Mantine モック | ロール/テキスト中心のアサーションへ書き換え |
| アクセシビリティ・コントラストの回帰 | 調整済みの値（gray.6, orange.9, dimmed 等）をトークンへ移植し、既存 a11y テストで確認 |

## 7. 変更履歴

- 2026-12-31: 初版作成（feat/ui-migration/spec.md、Phase 0 開始）
- 2026-12-31: Phase 0 に「パイロット移行とトークン確定」を追記
