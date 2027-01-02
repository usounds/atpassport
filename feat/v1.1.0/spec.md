# Mantine → shadcn/ui 移行計画

- 管理場所: `feat/v1.1.0/spec.md`
- 作成日: 2026-12-31
- 最終更新: 2027-01-02
- 状態: Phase 5（Mantine 撤去・検証 進行中：E2E spec 更新・全5プロジェクト E2E 完了、CSP nonce 修正済み。最終 production 再ビルド / browser_check と最終報告待ちのため Phase 5 完了扱いではない）。Phase 4: home / handles 完了、静的コンテンツ系グループ / example / developers/verify/mock-pds / authentication / share/[token] / add / directory / directory/[domain] / developers/verify は実装・レビュー完了、guide 2ペイン目次 実装済み、UI改善グループ（本文幅・/about目次・開発者ポータル・トースト）実装・レビュー完了（browser_check/全E2E未実施）、SonarCloud 重複コード削減 PR #122 グループ（S1〜S6）は全グループ実装・レビュー完了（browser_check/全E2E未実施）、PR #122 静的解析指摘修正（Semgrep/SonarCloud）グループは全グループ実装・レビュー完了（browser_check/全E2E未実施）、Mobile Safari boarding フレーク修正（boarding.spec.ts:501）グループは全グループ実装・レビュー完了（browser_check/全テスト未実施）、依存関係更新・セキュリティ対応（/update）グループは実装・レビュー・全プロジェクト結合テスト・browser_check 完了（カバレッジ計装検証・GitHubアラート最終確認・deprecated最終集合差は権限制約で未実施）

> このファイルでフェーズとタスクを管理する。タスク完了時はチェックボックスを更新する。

## 1. 決定事項（承認済み）

| 項目 | 決定 |
| --- | --- |
| 移行先 | shadcn/ui（Tailwind CSS v4 + shadcn CLI v4） |
| 見た目 | shadcn/ui 標準ルックへ刷新（Mantine の 1:1 再現はしない）。機能・情報構造・a11y・i18n は維持し、ブランドカラー（passportNavy 等）とコントラスト要件はトークンで引き継ぐ |
| 移行方式 | 段階共存。Mantine と Tailwind/shadcn を一時共存させ、Phase 5 で Mantine を撤去 |
| ダークモード設定 | 旧 localStorage キー `mantine-color-scheme-value` は引き継がずリセット。自前 `ThemeProvider` の localStorage キー `theme` で再保存（`next-themes` 依存なし） |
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
7. UI Review 成果物の保存先（必須・例外なし）: visual / visual_after_review_fix および実画面確認のスクリーンショット・計測結果・レビュー結果は必ずリポジトリ直下の `ui-review/{task-id}/` に保存する。`/tmp`・`/private/tmp`・`$HOME` 配下などタスク固有でない共有一時ディレクトリは保存先・参照元を全面禁止。違反成果物はレビュー対象外・PASSにしない。`ui-review/` は `.gitignore` に登録し Git 管理外（登録済み）。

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
- デザインの現状課題: ボタンの質感（色・枠線・影・角丸・高さ）が画面ごとにバラバラ。フォントサイズ階層と bold の使用箇所も画面間で統一感がない

## 4. 技術方針

### 4.1 依存・設定
- 追加: `tailwindcss` v4, `@tailwindcss/postcss`, `shadcn`（CLI v4）, `sonner`（Radix 等は `shadcn add` 経由）。テーマは自前 `ThemeProvider`（`next-themes` は Phase 1 中に置換・依存削除済み）
- `components.json`: `@/components/ui` に配置、`src/lib/utils.ts`（`cn`）
- `postcss.config.mjs`: 共存中は Mantine preset と Tailwind を併記
- 共存中は Tailwind preflight を無効化（`tailwindcss/theme.css` + `tailwindcss/utilities.css` のみ読み込み）し、Mantine への影響を回避。Mantine 撤去後に preflight を有効化
- Tailwind utilities は cascade layer に入るため、unlayered の既存 CSS（globals.css / CSS Modules）より優先度が低い。既存 CSS と重なる箇所は移行時に整理する

### 4.2 テーマ・ダークモード
- 自前 `ThemeProvider`（`src/providers/ThemeProvider.tsx`、Context + `useSyncExternalStore`）で `<html class="dark">` を付与し、`ThemeScript`（`src/components/ThemeScript.tsx` / `src/lib/theme-script.ts`）で初回描画前に適用。`localStorage` キーは `theme`（`light` / `dark` / `system`、既定 `system`）（`next-themes` 依存なし）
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
| useMantineColorScheme | `useTheme`（自前 `ThemeProvider`） |
| useDisclosure / useDebouncedCallback | ローカル hooks |

### 4.6 CSP
- 自前 `ThemeScript`（`useServerInsertedHTML`）の inline script に nonce を渡す
- Mantine 撤去後、`MantineScript` / `get-nonce` / Mantine 向け `style-src` nonce 記述を整理（`style-src-attr 'unsafe-inline'` はインラインスタイル残存に応じ見直し）

### 4.7 テスト
- `src/test/utils.tsx` の Provider を更新（共存中は Mantine + ThemeProvider）
- Mantine モック依存をやめ、ロール/テキスト中心のアサーションへ書き換え
- E2E は承認後に `.dark` / `theme` localStorage キーへ更新（旧キーからの移行処理は不要）

### 4.8 デザインガードレール（Phase 0 で ui-designer が確定）

現状の課題: ボタンの質感が画面ごとにバラバラ。フォントサイズ階層と bold の使い方も統一感がない。

- ボタン: variant（primary / secondary / outline / ghost / destructive）と size を定義し、全画面で同じコンポーネント・同じ質感に統一する。画面固有のボタン上書き（`Directory.module.css` 等）は廃止する
- タイポグラフィ: 見出し・本文・ラベル・補足のサイズ階層を定義し（page title / section title / body / small / caption 等）、全画面で同じ階層を使う
- bold の使用ルール: 見出し・ラベル・限定された強調のみに限定し、本文では原則使わない。どの階層で semibold/bold を使うかをトークンとして決める
- アクセント色: neutral + ブランド（passportNavy 系 primary）+ セマンティック（success / error / warning）に絞る。スタンプやバッジの多色使いは必要最小限に整理する
- 影: 基本はボーダーで表現し、影は overlay・浮遊要素に限定する。`premium-card` 等の強い影は再設計する
- radius / spacing: radius は単一トークン、spacing は 4px グリッドで統一する
- アイコン: Tabler を継続し、カテゴリごとに size と strokeWidth を統一する
- フォーカス: すべてのインタラクティブ要素で同一のフォーカスリングを使う

## 5. フェーズ・タスクリスト

### Phase 0: 準備（着手条件）
- [x] 本計画ファイル `feat/v1.1.0/spec.md` 作成
- [x] 既存未コミット変更の確定（ユーザー側でコミット。重複ファイル: directory 系、developers/verify 系、messages/*.json）
- [x] ベースライン確認: Phase 1 実装後に `pnpm --filter frontend exec tsc --noEmit` / `lint` / 単体テスト（95 files / 826 tests）で green を確認（E2E は承認まで実施しない）
- [x] ui-designer: テーマ仕様（カラートークン、dark、タイポ、radius、spacing、ブランドカラー引き継ぎ）確定
- [x] ui-designer: デザインガードレール策定（4.8 を参照。ボタン質感の統一、フォントサイズ階層、bold 使用ルール、アクセント色・影・radius/spacing・アイコン stroke・フォーカスリングの統一）
- [x] ui-designer: デザインシステム仕様を `feat/design-system.md` に保存
- [x] パイロット移行とトークン確定: トップページ（`/[locale]/page.tsx` / `home.module.css`、確認は https://dev.atpassport.net/ja 相当。Header・Footer を含む表示全体）を先行移行し、ビフォーアフターを確認してトークン（primary、radius、dark 配色、フォント）を確定する（ui-designer → ui-implementer → ui-designer レビュー → ユーザー確認） — 実装・残箇所（ExtensionSection / PassportVisual トークン）移行・ui-designer レビューPASS・ユーザー確認済み（トップページ完了）
- [x] ui-designer: Phase 1・2 の移行デザイン仕様確定 — `feat/v1.1.0/design-system-phase1-2.md` に確定（D1〜D7 案 A 確定・設計レビュー最終指摘反映済み）
- [x] 残課題・ユーザー判断が必要な点の確認 — D1〜D7 案 A 確定・残課題確認済み（`feat/v1.1.0/design-system-phase1-2.md` §8）

### Phase 1: 基盤導入（共存開始・画面変化なし）
- [x] 依存追加: `tailwindcss`, `@tailwindcss/postcss`, `sonner`（`next-themes` は Phase 1 中に自前 `ThemeProvider` へ移行し依存削除済み）
- [x] `postcss.config.mjs` に Tailwind を併記（Mantine preset は維持、preflight は無効）
- [x] `npx shadcn@latest init`（`components.json`, `src/lib/utils.ts`, `src/components/ui`）
- [x] `globals.css` に Tailwind 読み込み、`@custom-variant dark`、テーマ変数、`:root.dark { color-scheme: dark; }` を追加
- [x] 自前 `ThemeProvider`（`ThemeScript` による初回描画前適用、`localStorage` キー `theme`、`<html class="dark">`）導入。共存中は Mantine の `data-mantine-color-scheme` を同期
- [x] `Toaster`（sonner）を配置（Mantine `Notifications` は Phase 5 まで残す）
- [x] `src/test/utils.tsx` の Provider 更新（共存中は MantineProvider と ThemeProvider の両方）
- [x] provider 変更のロジックレビュー（reviewer PASS、指摘修正後に再レビュー PASS）
- [x] ui-designer レビュー（パイロットで実施・PASS）、test / lint green は確認済み、チェックリスト更新
- 注: Phase 1 の基盤差分（globals.css / package.json / ThemeProvider / layout / test utils）は reviewer 2分割レビューで PASS（2026-12-31、指摘修正後再レビュー済み）。
- パイロット実装済み（未コミット）: トップページ（page.tsx / home.module.css）、Header、Footer、sonner Toaster。ui-designer デザインレビュー初回 REVISE → 修正後 PASS（コード確認範囲、画面未確認）。単体テスト 96 files / 835 tests pass、tsc / lint pass。E2E はユーザー画面承認後のみ。
- トップページ追加対応（2026-12-31）: ダークモードのリロード時フラッシュ修正（layout で `mantine-color-scheme` cookie を読んで SSR 時の Mantine 初期テーマを一致、ThemeSync で cookie 更新）、Header テーマ切替アイコンの初期非表示修正（Sun/Moon 両方を SSR 描画し `dark:` で出し分け）、ExtensionSection の shadcn/Tailwind 化、PassportVisual の `--mantine-*` / `--passport-*` → `--brand-*` 置換。ブラウザ計測でダーク初回フレームから dark を確認、単体テスト 96 files / 838 tests pass、ui-designer レビュー PASS（コード確認範囲）。

### Phase 2: 共通コンポーネント・hooks・通知

#### 2-1 hooks
- [x] `useDisclosure` → ローカル hook。対象: AuthAccountItem, ShareSection, AssociationItem（ShareSection / AssociationItem は handles 移行で完了、AuthAccountItem は D7 案 A 確定に従い `useState(false)` へ置換済み・ラッパー hook は新設しない）
- [x] `useDebouncedCallback` → ローカル hook。対象: RegisterForm（handles 移行で完了）
- [x] hooks のロジックレビュー（reviewer）（handles 分の hook 置換は reviewer Round 2 PASS、Phase 2 残課題分は expert-reviewer 実装レビュー PASS）

#### 2-2 通知（直接 sonner へ置換）
- [x] `notifications.show/update` を sonner へ置換（D1 案 A 確定により AuthSuggestedAccountItem 削除で 2 呼び出し減少し、残存 3 ファイル 31 呼び出しを置換済み）
  - 対象: `useHandleActions.ts`, `AuthSuggestedAccountItem.tsx`, `ExpressLoginSetting.tsx`, `AuthAccountList.tsx`, `AddHandleClient.tsx`, `DeveloperPortal.tsx`（`useHandleActions.ts` / `ExpressLoginSetting.tsx` は handles 移行で完了、`AuthSuggestedAccountItem.tsx` は D1 案 A 確定により削除、Phase 2 残存 `AuthAccountList.tsx` 1 / `AddHandleClient.tsx` 3 / `DeveloperPortal.tsx` 27 を置換済み）
  - loading → success/error の遷移は `toast.loading` + id で表現、色分けは variant/className で表現
- [x] 通知関連テスト更新: `ExpressLoginSetting.test.tsx`, `AuthSuggestedAccountItem.test.tsx`, `useHandleActions.test.tsx`, `AddHandleClient.test.tsx`, `DeveloperPortal.test.tsx`（`ExpressLoginSetting.test.tsx` / `useHandleActions.test.tsx` は handles 移行で更新済み、`AuthSuggestedAccountItem.test.tsx` は D1 案 A 確定により削除、`AddHandleClient.test.tsx` / `DeveloperPortal.test.tsx` は更新済み）
- [x] 通知変更のロジックレビュー（reviewer）（expert-reviewer 実装レビュー PASS）

#### 2-3 共通コンポーネント
- [x] `CustomBadge`, `FirstUseNotice`, `CancelReturnLink`, `PassportBook`, `ExtensionSection`, `AssociationList`, `AssociationListClient`, `AssociationItem`（`AssociationList.module.css` 含む）（`PassportBook`, `ExtensionSection`, `AssociationList` 系, `AssociationItem` は handles / パイロットで完了、`CustomBadge` は Mantine 非依存アダプタへ移行〔D2 案 A〕、`FirstUseNotice` / `CancelReturnLink` は新規実装済み）
- [x] `AuthAccountItem`, `AuthAccountList`, `AuthSuggestedAccountItem`, `RegisterForm`, `ExpressLoginSetting`（`RegisterForm`, `ExpressLoginSetting` は handles 移行で完了、`AuthSuggestedAccountItem` は D1 案 A 確定により削除、`AuthAccountItem` / `AuthAccountList` は移行済み）
- [x] `ShareModal`, `ShareSection`（handles 移行で完了）
- [x] 対応テスト更新: `AssociationListClient.test.tsx`, `AssociationItem.test.tsx`, `AuthAccountItem.test.tsx`, `AuthAccountList.test.tsx`, `AuthSuggestedAccountItem.test.tsx`, `RegisterForm.test.tsx`, `ExpressLoginSetting.test.tsx`（`AssociationListClient` / `AssociationItem` / `RegisterForm` / `ExpressLoginSetting` は handles 移行で更新済み、`AuthSuggestedAccountItem.test.tsx` は削除、`AuthAccountItem.test.tsx` / `AuthAccountList.test.tsx` は更新済み。`FirstUseNotice.test.tsx` / `CancelReturnLink.test.tsx` / `CustomBadge.test.tsx` を追加）
- [x] ui-designer レビュー（バッチごと）（handles 対象分は実画面レビュー PASS、Phase 2 残課題分も visual 実画面レビュー PASS）
- [x] expert-reviewer 実装レビュー PASS（Phase 1/2 実装・visual PASS 完了。単体 104 files / 1004 tests pass、`tsc` 成功、`lint` エラー 0）
- 注: 静的コンテンツ系グループで `StaticArticle` / `MarkdownProse` / `TableOfContents`（ガイド目次）を新規追加（shadcn/Tailwind 実装）

### Phase 3: シェル
- [ ] `Header.tsx` / `Header.module.css`: Burger→Sheet, Menu→DropdownMenu, テーマ切替→next-themes、useDisclosure 置換
- [ ] `Footer.tsx`
- [ ] `error.tsx`, `not-found.tsx`, `global-error.tsx`（コメント整理含む） — 静的コンテンツ系グループで移行済み（実装・レビュー完了、UI確認待ち・E2E未実施）
- [ ] `layout.tsx` 周辺の Stack 等を Tailwind 化（MantineProvider・Mantine CSS・MantineScript は Phase 5 まで残す）
- [ ] `Header.test.tsx` 更新（テーマ切替テストを next-themes ベースへ）
- [ ] ui-designer レビュー、reviewer レビュー（テーマ切替）
- [ ] ユーザーUI確認（承認前は「UI確認待ち・E2E未実施」）

### Phase 4: ページ移行

#### ページ別進捗

| ページ / 領域 | 主な対象 | 状態 |
| --- | --- | --- |
| トップページ（home） | `app/[locale]/page.tsx`, `home.module.css`, `ExtensionSection`, `PassportVisual` | 完了（パイロット） |
| 共通シェル | `Header`, `Footer`, `layout.tsx`（ThemeProvider / ThemeSync / Toaster）, `globals.css`, `components/ui/*` | 完了（パイロット） |
| about | `app/[locale]/about/page.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| terms | `app/[locale]/terms/page.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| privacy | `app/[locale]/privacy/page.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| developers/guide | `app/[locale]/developers/guide/page.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施（2ペイン目次 TOC 実装済み・レビュー待ち） |
| example | `app/[locale]/example/ExampleAppClient.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| developers/verify/mock-pds | `app/[locale]/developers/verify/mock-pds/page.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| authentication | `app/[locale]/authentication/page.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| share/[token] | `app/[locale]/share/[token]/page.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| add | `app/[locale]/add/page.tsx`, `AddHandleClient.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| directory | `app/[locale]/directory/page.tsx`, `DirectoryClient.tsx`, `Directory.module.css`, `CategoryFilterPopover.tsx`, `TagFilterPopover.tsx`, `ScreenshotGallery.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| directory/[domain] | `app/[locale]/directory/[domain]/page.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| handles | `app/[locale]/handles/page.tsx`, `AssociationList`, `AssociationListClient`, `AssociationItem`, `PassportBook`, `RegisterForm`, `ExpressLoginSetting`, `ShareSection`, `ShareModal`, `useHandleActions` | 完了（E2E 全5プロジェクト pass） |
| developers/verify | `DeveloperPortal.tsx`, `DomainList.tsx`, `VerifyDomainStepper.tsx`, `PortalShell.tsx`, `PortalLoading.tsx`, `AppInfoSourceSelector.tsx`, `DeveloperLoginClient.tsx`, callbacks / `Portal.module.css` | 実装・レビュー完了、UI確認待ち・E2E未実施 |
| エラーページ | `error.tsx`, `not-found.tsx`, `global-error.tsx` | 実装・レビュー完了、UI確認待ち・E2E未実施 |

- 共有コンポーネント（Auth系 / Association系 / Share系 / RegisterForm / ExpressLoginSetting / CustomBadge / PassportBook / useHandleActions / hooks / notifications）は **Phase 2** で管理する（この表はページ単位）。
- 進捗更新ルール: 各ページの移行完了時にこの表の「状態」と該当タスクのチェックボックスを更新し、`## 7. 変更履歴` に追記する。

#### 4-0 静的コンテンツページ
- [x] home（`page.tsx`, `home.module.css`, ExtensionSection, PassportVisual） — パイロットで移行完了
- [ ] about, terms, privacy, developers/guide — 実装・レビュー完了、UI確認待ち・E2E未実施
- [ ] エラーページ（error.tsx, not-found.tsx, global-error.tsx） — 実装・レビュー完了、UI確認待ち・E2E未実施
- [x] example, developers/verify/mock-pds, authentication, share/[token] — 実装・レビュー完了、UI確認待ち・E2E未実施
- [x] ui-designer レビュー、test / lint — 対象ページすべてで完了扱い（ui-designer 実画面レビュー・expert 実装レビュー・reviewer ui_logic レビュー PASS、各実装・修正時の対象範囲で Vitest / tsc / eslint pass）
- 注: 静的コンテンツ系グループ（about / terms / privacy / developers/guide / error / not-found / global-error）は ui-designer 一時レビュー（修正3点→再確認 OK）、expert 実装レビュー2往復（指摘修正）、通常 reviewer PASS。単体 98 files / 910 tests pass（実装完了時点）。移行対象11ファイルに Mantine / lp-* 残留なし。

#### 静的コンテンツ系グループ（UI確認待ち・E2E未実施）
- 対象: `about`, `terms`, `privacy`, `developers/guide`, `error`, `not-found`, `global-error`
- 共通基盤: 新規 `components/StaticArticle.tsx`, `components/markdown/MarkdownProse.tsx`、`components/ui/table.tsx` 拡張、`components/ui/alert.tsx` の `info` variant、`components/PassportBook.tsx` の `PassportPage variant`（既定 classic 維持 / refreshed 追加）、`globals.css` の `.bluesky-embed a`
- 実装: about（見出し正規化 H1 1 / H2 4 / H3 15、表 `scope`・`th[scope="row"]`・`min-w-lg`、Bluesky 埋め込みの `pre` 分岐）、terms / privacy（`StaticArticle` + 共通 prose、実リスト）、developers/guide（`section[aria-labelledby]` + plain `<a>` CTA、`role="alert"` 不使用）、error / not-found（`PassportPage variant="refreshed"`、404 gold スタンプ）、global-error（固定ライト、`<style>` なし・UA フォーカス維持）
- レビュー: ui-designer 実画面レビュー（修正3点: dark 背景帯・guide 余白・about 表 → 再確認 OK）、expert 実装レビュー2往復（Bluesky 判定の完全一致・forced-colors フォーカス・Button の `focus-visible:outline-hidden` 等 → 修正）、通常 reviewer PASS
- 検証: `tsc` / `lint` error 0、単体 98 files / 910 tests pass（グループ実装時点）、移行対象11ファイルに `@mantine/` / `lp-*` 残留なし
- 状態: **UI確認待ち・E2E未実施**（画面承認後に全プロジェクト E2E を実行し完了反映）

#### guide 2ペイン目次（TOC）（実装済み・ui-designer レビュー待ち）
- 要件: デスクトップで 2 ペイン + 右 sticky 目次（Zenn 記事風）、対象は guide のみ、H2 + H3 を階層表示（H4 省略）、モバイル非表示、スクロール連動ハイライト
- 設計: ui-designer → expert 設計レビュー2往復 → ui-designer 反映 → 通常 reviewer 最終確認 PASS
- 実装 Batch 1〜3 完了:
  - Batch 1: `packages/frontend/package.json` / `pnpm-lock.yaml`（`unified@^11.0.5` / `remark-parse@^11.0.0` を direct 依存に追加）、新規 `src/lib/markdown-toc.ts`（AST から H2/H3 抽出・GitHub 互換 slug・NFC・発行済み ID の Set で衝突回避）、`MarkdownProse.tsx` に `headingIds`（h3 は id があるときのみ `scroll-mt-24`、h2 は不変）
  - Batch 2: `MarkdownProse.tsx` の `#` 同一タブリンク分岐、新規 `components/TableOfContents.tsx`（`nav aria-labelledby`、入れ子 `<ol>`、SSR 安全な初期 active、`isHeadingPinnable` / token 付き `finalizeLanding`、rAF×2 + scrollend、`(min-width: 64rem)`、hash の安全デコード）、`StaticArticle.tsx` に `toc` prop（未指定時は従来どおり、指定時は aside DOM 先行 + `lg:order-1/2` の 2 ペイン、本文に `data-slot="static-article-body"`）、`guide/page.tsx` 統合（TOC タイトル `目次` / `On this page`、新規 i18n キーなし）、`StaticPages.test.tsx` の本文スコープ化
  - Batch 3: 新規 `src/lib/__tests__/markdown-toc.test.ts`（13 tests）、新規 `src/components/__tests__/TableOfContents.test.tsx`（48 tests）、`StaticContentStructure.test.tsx` / `StaticPages.test.tsx` 追記（計 9 tests）
- 検証: Batch 2 完了時点 99 files / 923 tests pass（`tsc` / `lint` error 0、`pnpm install --frozen-lockfile` 成功）。TOC 追加後の全件再検証はユーザー指示により中断（各テストファイルの pass 報告あり）
- 状態: **ui-designer 一時レビュー待ち・E2E未実施**（実画面スクリーンショット撮影・全件検証は中断、再開時に実施）

#### 4-1 add / directory（既存未コミット変更の確定後に着手）
- [x] add（`add/page.tsx`, `AddHandleClient.tsx`） — 実装・レビュー完了、UI確認待ち・E2E未実施
- [x] directory（`page.tsx`, `DirectoryClient.tsx`, `Directory.module.css`, `CategoryFilterPopover.tsx`, `TagFilterPopover.tsx`, `ScreenshotGallery.tsx`, `[domain]/page.tsx`） — 実装・レビュー完了、UI確認待ち・E2E未実施
- [x] テスト更新: `AddHandleClient.test.tsx`, `DirectoryClient.test.tsx` — 更新済み（各実装・修正時の対象範囲で pass）
- [x] ui-designer レビュー、reviewer レビュー（フィルタ・通知の回帰確認） — 完了扱い（ui-designer 実画面レビュー・impl_review（expert-reviewer）・ui_logic_review（reviewer）PASS）
- [ ] ユーザーUI確認

#### 4-2 developers/verify
- [x] `DeveloperPortal.tsx` — 実装・レビュー完了、UI確認待ち・E2E未実施
- [x] `DomainList.tsx`（MultiSelect→Command+Popover, LoadingOverlay 等） — 実装・レビュー完了、UI確認待ち・E2E未実施
- [x] `VerifyDomainStepper.tsx`（Stepper→独自、CopyButton→独自） — 実装・レビュー完了、UI確認待ち・E2E未実施
- [x] `PortalShell.tsx`, `PortalLoading.tsx`, `AppInfoSourceSelector.tsx`, `DeveloperLoginClient.tsx`, `Portal.module.css` — 実装・レビュー完了、UI確認待ち・E2E未実施
- [x] `callback/page.tsx`, `callback/CallbackHandler.tsx`, `atpassport/callback/page.tsx`, `atpassport/callback/PassportCallbackHandler.tsx` — 実装・レビュー完了、UI確認待ち・E2E未実施
- [x] テスト更新: `DeveloperPortal.test.tsx` — 更新済み（各実装・修正時の対象範囲で pass）
- [x] ui-designer レビュー、reviewer レビュー（状態遷移・通知の回帰確認） — 完了扱い（ui-designer 実画面レビュー・impl_review（expert-reviewer）・ui_logic_review（reviewer）PASS）
- [ ] ユーザーUI確認

#### example / mock-pds / authentication / share/[token] / add / directory / developers/verify グループ（UI確認待ち・E2E未実施）
- 対象: `example`, `developers/verify/mock-pds`, `authentication`, `share/[token]`, `add`, `directory`, `directory/[domain]`, `developers/verify`
- 設計書（7件）: `ui-review/task_bee3f0c5ec96/example-migration-design.md`, `ui-review/task_dd5b403e73f7/mock-pds-design.md`, `ui-review/task_d74d0813dfff/authentication-design.md`, `ui-review/task_2cafd1aba304/share-token-design.md`, `ui-review/task_8a1cba12d2f4/add-design.md`, `ui-review/task_aeeef0d04efe/directory-design.md`, `ui-review/task_f9506ab7fb23/design.md`
- 実装: ui_impl 19タスク＋ui_fix 8タスク＋review_fix 1タスク
- visual: ui-designer 実画面レビュー（指摘→修正→限定再レビューを含む）
- visual 指摘修正: mock-pds-valid-hydration-mismatch / add-loading-label-shift / verify-dark-background-gap / verify-oauth-fetch-button-alignment / verify-stepper-switch-alignment / directory-card-footer-dashed-box / directory-dark-background-band / directory-card-title-320-break / directory-40em-boundary
- impl_review 指摘修正: directory-list-domain-subtitle-centered（一覧カードのドメイン中央寄せ→`self-center` 削除）
- レビュー: impl_review（expert-reviewer）PASS、ui_logic_review（reviewer）PASS。注記: 一部テストファイルは調査予算上限で逐条未読（実装担当の検証と visual / impl / ui_logic の主要確認は完了）
- Mantine: 対象ページ内の Mantine 残存なし（共通 layout 等の Mantine は Phase 5 まで残す）
- 検証: 各実装・修正時の対象 Vitest / `tsc --noEmit` / eslint pass（フル E2E・フルテストスイートは未実行、E2E はユーザー UI 承認後のみ）
- 状態: **UI確認待ち・E2E未実施**（画面承認後に全プロジェクト E2E を実行し完了反映）

#### handles（完了）
- [x] `PassportBook` / `AssociationList` / `AssociationList.module.css` の shadcn/Tailwind 化
- [x] `AssociationItem`（Card/Avatar/Menu/Modal/Dialog 等）の移行
- [x] `ShareSection` / `ShareModal`（Modal→Dialog、Tooltip 等）の移行
- [x] `RegisterForm`（TextInput→Input、Checkbox、debounce hook 等）の移行
- [x] `ExpressLoginSetting`（Switch/Select/SegmentedControl→ToggleGroup、通知）の移行
- [x] `useHandleActions` の通知を sonner 化、`useDisclosure`/`useDebouncedCallback` 置換
- [x] 関連テスト更新・ui-designer 実画面レビュー PASS・E2E 全5プロジェクト pass
- 注: reviewer Round 2 PASS、ui-designer 実画面レビュー OK、expert 最終レビュー後に最終2点修正。単体 97 files / 894 tests pass。

#### UI改善グループ（本文幅・/about目次・開発者ポータル・トースト）（実装・レビュー完了、UI確認待ち・E2E未実施）
- 設計書: `ui-review/task_3cf9df0c843c/ui-improvements-design.md`（設計レビュー・design_fix 2回反映済み）
- 要件1（本文幅統一）: `packages/frontend/src/lib/page-layout.ts` を新設し、`PAGE_CONTAINER_BASE`（`box-border mx-auto w-full max-w-6xl px-4 sm:px-6`）、`PAGE_CONTAINER_DEFAULT`（`py-12 md:py-20`）、`PAGE_CONTAINER_COMPACT`（`py-8 sm:py-14`）、`PAGE_FOCUSED_CARD`（`mx-auto w-full max-w-xl`）、`PAGE_PROSE_CARD`（`mx-auto w-full max-w-3xl`）を全対象ページで共有。Home / Header / Footer 基準（外枠 1152px・内側 1104px）へ統一し、Directory / Directory 詳細 / PortalShell の `62.5rem` を `max-w-6xl` へ、StaticArticle の 2 ペインを `lg:grid-cols-[minmax(0,1fr)_16rem]`（記事 808px + gap 40px + TOC 256px = 1104px）へ変更。法務（privacy / terms）の `max-w-3xl`（768px）、集中カード `max-w-xl`（576px）、ポータル未認証カード `max-w-[420px]`、mock-pds 内側 `max-w-lg`（512px）、Directory の `640px` / `641px` 列境界は維持
- 要件2（/about 目次）: `extractMarkdownToc` に後方互換 `ExtractMarkdownTocOptions.depthMap` を追加し、`/about` は `{ depthMap: { 1: 2, 2: 3 } }` で日英とも 9 件（h2 4・h3 5、FAQ 個別質問は除外）を抽出。`about/page.tsx` の `#` / `##` 見出しと `MarkdownProse` の TOC 対象見出しに `tabIndex={-1}`（`about` は `id`・`scroll-mt-24` も）を付与し、`StaticArticle` + `TableOfContents` を `/developers/guide` と共通化。モバイルは単一 `<nav>` を折りたたみカード化（`useId`、`min-h-11` トグル）し、閉時は `hashchange` のみ常時購読・展開中のみ `scroll` / `resize` / `scrollend` を購読。再展開・`resize`・幅切替では `reevaluatePinAndSync()` で `scrollY` 差だけでなく現在の見出し座標と `isHeadingPinnable()` を再評価してピンを解除・再計算。TOC リンク選択は `preventDefault()` せずネイティブハッシュ履歴を維持し、`startPin` → モバイル折りたたみ → 次 rAF で `scrollIntoView({ block: 'start' })` → `focus({ preventScroll: true })` の順に実行。`Escape` はモバイル幅（`!matchMedia('(min-width: 64rem)').matches`）かつ展開中のみ閉じてトグルへフォーカス復帰
- 要件3（開発者ポータル）: `VerifyDomainStepper` のステップ見出しは `tabIndex={-1}` と遷移時 `focus()` を維持しつつ、入力種別判定（`event.detail === 0` とコンテナ内 `pointerdown` / `keydown` 追跡）で `data-focus-ring="visible"` を制御（ポインター遷移は枠なし、キーボード遷移はリング表示、Forced Colors 対応）。見出しが画面外（`rect.top < anchorTop || rect.bottom > window.innerHeight`）のときのみ `scroll-mt-24` 付き `scrollIntoView`（`prefers-reduced-motion` 尊重）後に `focus({ preventScroll: true })` を実行。ステッパーは実効バリデーションと訪問状態に基づく 4 状態（`current` / `completed` / `skipped` / `upcoming`）を `data-step-state` で分離し、初期状態から `boarding_section` へショートカットしても Step 0/1 を完了扱いにせず、非公開時は Step 2 を `skipped` にする（`aria-current="step"`・`canSelectStep`・`disabled` は維持）。共有 `Button` は `h-auto min-h-11`・`whitespace-normal` で上書きし、無効時は `loading ? 'disabled:opacity-60' : 'disabled:opacity-100'` の排他指定で `disabled:opacity-50` を上書き。`AppInfoSourceSelector`（新規登録の `VerifyDomainStepper` と既存編集の `DomainList` で共用）とステッパー内スイッチ行は `<Label htmlFor>` 自体に `min-h-11 py-2.5` と `before:absolute before:inset-0` を付与したカード行で実タップ領域 44px 以上を保証（`Switch` / `Checkbox` / スピナーは `relative z-10`、エラー文は行外、`aria-*` 維持）。`DomainList` / `DeveloperPortal` の見出しフォーカスも統一
- 要件4（トースト）: `components/ui/sonner.tsx` の `<Toaster>` 既定位置を `position="bottom-left"` に統一（成功・ローディング含む全トーストが対象、`DeveloperPortal` の loading → error / success 同一 ID 更新は維持）。`resolveDesktopOffset`（`>= 601px`）と `resolveMobileOffset`（`<= 600px`）を追加し、`env(safe-area-inset-*)` を下限とした非対称・部分・スカラー上書き規則を実装。モバイルは Sonner 2.0.8 の `width: calc(100% - var(--mobile-offset-left) * 2)` に合わせ、`max(leftCandidate, rightCandidate, env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px))` を `left` / `right` 双方へ設定。既存の `Escape` フォーカス退避は維持
- 変更ファイル（全 25 ファイル、`packages/frontend/src/` 配下）: 本番 18（新規 1: `lib/page-layout.ts`、変更 17: `app/[locale]/directory/page.tsx`, `app/[locale]/directory/[domain]/page.tsx`, `app/[locale]/developers/verify/PortalShell.tsx`, `app/[locale]/developers/verify/mock-pds/page.tsx`, `app/[locale]/authentication/page.tsx`, `app/[locale]/example/ExampleAppClient.tsx`, `components/PassportBook.tsx`, `lib/markdown-toc.ts`, `components/markdown/MarkdownProse.tsx`, `components/TableOfContents.tsx`, `components/StaticArticle.tsx`, `app/[locale]/about/page.tsx`, `app/[locale]/developers/verify/VerifyDomainStepper.tsx`, `app/[locale]/developers/verify/AppInfoSourceSelector.tsx`, `app/[locale]/developers/verify/DomainList.tsx`, `app/[locale]/developers/verify/DeveloperPortal.tsx`, `components/ui/sonner.tsx`）、単体テスト 7（`lib/__tests__/markdown-toc.test.ts`, `components/__tests__/TableOfContents.test.tsx`, `app/[locale]/__tests__/StaticContentStructure.test.tsx`, `app/[locale]/__tests__/StaticPages.test.tsx`, `app/[locale]/developers/verify/__tests__/VerifyDomainStepper.test.tsx`, `app/[locale]/developers/verify/__tests__/AppInfoSourceSelector.test.tsx`, `components/__tests__/Sonner.test.tsx`）
- 検証: 単体テスト 9 ファイル 206 件 pass（更新 7 ファイル＋既存 `DeveloperPortal.test.tsx` / `DomainList.test.tsx`、Node 24.22.3 では Vitest に `--execArgv=--no-experimental-webstorage` を付与）、`tsc --noEmit` pass、eslint pass、visual PASS（`ui-review/task_83fdc2902672/review.md` 他）、impl_review PASS（`ui-review/task_749bd21c1cbd/review.md`）。`browser_check`・全 E2E は未実施（後続工程・UI 承認後に実施）
- 状態: **UI確認待ち・E2E未実施**（`browser_check`・全 E2E は後続）

#### Semgrep 非リテラル RegExp 警告修正グループ（実装・レビュー完了、E2E未実行）
- 対象3ファイル: `packages/frontend/e2e/a11y.spec.ts`（`settleTheme` の `new RegExp` を `THEME_CLASS: Record<'light' | 'dark', RegExp>` のリテラル表 `/\blight\b/` / `/\bdark\b/` へ）、`packages/frontend/e2e/directory-filters.spec.ts`（`openFilterPopover` の `new RegExp` を `FILTER_TRIGGER_NAME: Record<'カテゴリ' | 'タグ', RegExp>` のリテラル表 `/^カテゴリで絞り込み/` / `/^タグで絞り込み/` へ）、`packages/frontend/src/components/__tests__/AuthAccountItem.test.tsx`（`menuButtonName` を `` `manage_account @${handle}` `` 文字列返却へ）
- 内容: 非リテラル RegExp（動的 `new RegExp`）警告を挙動維持のまま解消。a11y は class の単語境界一致、directory-filters はフィルタボタン accessible name の先頭一致、AuthAccountItem は `getByRole('button', { name })` の文字列完全一致を維持
- 検証: 3ファイルに `new RegExp` 残存なし、eslint（e2e 2ファイルエラー0、`AuthAccountItem.test.tsx` は設定上 ignore 対象）、`tsc --noEmit` pass、`AuthAccountItem.test.tsx` 9 tests pass、E2E 未実行
- レビュー: logic_review PASS（根拠 `ui-review/task_b84b005f4427/review.md`）
- 範囲外残存: `e2e/theme.spec.ts`・`e2e/mobile.spec.ts`・`e2e/basic.spec.ts` の `new RegExp` は本グループ範囲外のため未変更
- 状態: **E2E未実行**

#### SonarCloud 重複コード削減 PR #122 グループ（全グループ実装・レビュー完了、browser_check/全E2E未実施）
- 対象: 既存13ファイル＋新規共通化4ファイル（計17ファイル、`packages/frontend/src/` 配下）。挙動・表示・a11y・ビジネスロジックは維持し、重複コードのみ削減
- S1（ディレクトリフィルタ）: `app/[locale]/directory/CategoryFilterPopover.tsx` / `TagFilterPopover.tsx` を新規 `app/[locale]/directory/filter-popover-shared.ts`（`useFilterPopover` / `FilterPopoverShell` / `FilterNoResults` / `clearFilterSelection` 等）へ共通化。ポップオーバー幅（Category 360px / Tag 300px）・ARIA（`role="dialog"` / `aria-label` / `aria-live` 等）・キーボード操作（Enter/Space/Escape/Tab 境界）・外側クリック・フォーカス復帰・検索/選択・DOM/クラスを維持
- S2（Association / Auth アカウント行）: `components/AuthAccountItem.tsx` / `components/AssociationItem.tsx` を新規 `components/association-item-shared.tsx`（`AssociationProfileAvatar` / `AssociationItemMenu` / `AssociationItemDeleteDialog` / `useAssociationItemActions` / `getPdsHostname`）へ共通化。namespace・label key・data 属性・delete の className/variant 差分のみ呼び出し側で指定し、削除確認ダイアログのフォーカス・メニュー ARIA/disabled・コールバック順序を維持
- S3（静的コンテンツ）: `app/[locale]/privacy/page.tsx` / `terms/page.tsx` / `about/page.tsx` を新規 `lib/static-page.tsx`（`generateStaticContentParams` / `createStaticContentMetadata` / `createLegalPage` 等）へ共通化。法務2ページの `descriptions`・メタデータ・`StaticArticle` 表示（TOC なし・`max-w-3xl`）と about の TOC（9件・FAQ 除外）・SEO（JSON-LD 含む）・見出し正規化・表示を維持
- S4（開発者ポータル）: `app/[locale]/developers/verify/DomainList.tsx` / `DeveloperPortal.tsx` を新規 `app/[locale]/developers/verify/portal-shared.tsx`（`SettingsSection` / `TextField` / `TextareaField` / `PortalSwitchRow` / `PolicyUrlField` / `extractPortalErrorKey` / `resolvePortalBaseErrorMessage`）等で共通化。`DomainList` は `policyFields`（`PolicyUrlField` 2件）へ集約、`DeveloperPortal` は `showPortalErrorToast` / `resolveVerifyErrorMessage` / `resolveWithdrawErrorMessage` へ集約。44px タップ領域（`min-h-11` + `before:absolute before:inset-0`）・ARIA・スイッチのラベル関連付け・エラー toast 引数（同一 ID / duration / セッション失効時ログアウト）を維持
- S5（アクセス・DB 内部ヘルパー）: `lib/app-access.ts`（`activeVerifiedDomainCondition` / `associationCondition` / `isBoardingTransactionCancelled` / `hasUnsupportedUrlComponents`）、`lib/db.ts`（`conditionalCheckFailed` / `transactionCancelled` / `getMemoryTable` / `matchesKey` / `findItemIndex` / `findItem` / `putItemKey` / `assertCondition` 等）を内部ヘルパー化。DynamoDB 条件式・エラー名・トランザクション/Update 条件・stub セマンティクスを維持
- S6（セキュリティ・検証 fetcher 内部ヘルパー）: `lib/security.ts`（`queryVerifiedDomains` / `PUT_METADATA_FIELDS` / `VerifiedDomain` 型整理）、`lib/verification-fetch.ts`（`requestPinned` / `resolvePublicAddresses` / `firstSuccessfulAddress` / `isValidIPv4Parts` / `parseIPv6Groups` / `ipv4FromWords` 等）を内部ヘルパー化。SSRF 防御（IPv4/IPv6 判定・DNS 検査・loopback 例外）・エラー文言・Content-Type/JSON 検証・64KB 上限・タイムアウト・戻り値型を維持
- 検証: 各バッチの限定単体テスト（S1 42件、S2 17件、S3 19件、S4 77件、S5 23件、S6 20件）、`tsc --noEmit` 成功、eslint 成功、E2E 未実行
- レビュー: logic_review PASS（S1 `ui-review/task_1d6022b1ce92/review.md`、S2 `ui-review/task_d16cd80ece3a/review.md`、S3 `ui-review/task_4a5a2775f426/review.md`、S4 `ui-review/task_b155fa341b32/review.md`、S5+S6 `ui-review/task_4ecd047f52e7/review.md`。静的確認中心で、レビュー担当のシェル権限制約によりテスト・型チェックは実装側検証結果に基づく）
- 状態: **全グループ実装・レビュー完了、browser_check/全E2E未実施**

#### PR #122 静的解析指摘修正（Semgrep/SonarCloud）グループ（全グループ実装・レビュー完了、browser_check/全E2E未実施）
- 対象5ファイル: `packages/frontend/scripts/e2e-review-server.mjs`、`packages/frontend/src/lib/markdown-toc.ts`、`packages/frontend/src/components/TableOfContents.tsx`、`packages/frontend/src/app/[locale]/developers/verify/VerifyDomainStepper.tsx`、`packages/frontend/src/components/AssociationItem.tsx`
- (a) `packages/frontend/scripts/e2e-review-server.mjs`: GitHub Advanced Security Semgrep `javascript.lang.security.audit.detect-non-literal-regexp` 解消のため、`isManagedServer` の動的 `new RegExp` を廃止し、リテラル正規表現 `/(?:^|\s)(?:-p|--port)(?:=|\s+)(\d+)(?=\s|$)/g` の数字キャプチャを `Number` 比較へ変更（`-p N` / `--port N` / `--port=N`、next・dev 判定、起動/停止/状態管理/`--status` の既存挙動を維持）。`state.port` は整数かつ 1..65535 を検証。`execFileSync` の `ps` を固定絶対パス `/bin/ps`（`PS_BIN`）に変更し SonarCloud `javascript:S4036`（PR 品質ゲート `new_security_rating` 2 の要因）を解消
- (b) `packages/frontend/src/lib/markdown-toc.ts`: `slugify` のスーパーリニア正規表現 `/^-+|-+$/g` をアンカー付き2回の置換（`/^-+/` と `/-+$/`）へ分割し `typescript:S8786` を解消（出力等価）
- (c) `packages/frontend/src/components/TableOfContents.tsx` と `packages/frontend/src/app/[locale]/developers/verify/VerifyDomainStepper.tsx`: `parseFloat` を `Number.parseFloat` に置換（`typescript:S7773`）
- (d) `packages/frontend/src/components/AssociationItem.tsx`: 非インタラクティブな `div` の JSX `onClick` を廃止し、`ref` + `useEffect` のネイティブ click リスナーへ置換（`typescript:S6848`）。除外セレクタ（`button, a, input, textarea, select, [role=menuitem], [role=menu], [role=dialog]`）と `touchSessionAction` 呼び出し、cleanup、DOM/class/data 属性/role/アニメーション/キーボード挙動を維持
- 検証: 限定単体テスト markdown-toc 16件、AssociationItem 8件、TableOfContents/VerifyDomainStepper 81件、`tsc --noEmit` 成功、`e2e-review-server.mjs` は `node --check` と `--status` 正常終了、E2E 未実行
- レビュー: logic_review PASS（根拠 `ui-review/task_d7d31bce0799/review.md`、findings なし）
- 状態: **全グループ実装・レビュー完了、browser_check/全E2E未実施**

#### Mobile Safari boarding フレーク修正（boarding.spec.ts:501）グループ（全グループ実装・レビュー完了、browser_check/全テスト未実施）
- 背景: CI run 53259243078 の test & lint で Mobile Safari ステップが exit 1。`boarding.spec.ts` の 501 が flaky、524 が failed で、共通して `registerHandleViaUi` の「ハンドルを登録して始める」クリックで90秒タイムアウト
- 原因: React hydration 完了前の `fill` により controlled input の値が再レンダー（checkbox click）で消え、submit ボタンが disabled のままになる競合
- 修正: `packages/frontend/e2e/boarding.spec.ts` のみ。`registerHandleViaUi` に `networkidle` 待ち、checkbox check の `toPass`、check 後の入力値と submit enabled 検証、未同期時の handle 再入力を追加。検証意図・アサーションは維持しアプリコード変更なし
- 検証: eslint 成功、`tsc --noEmit` 成功、Mobile Safari 限定で対象テスト `repeat-each=10` が 10 passed、単一 spec の serial グループ全体 17 passed
- 証跡: `ui-review/task_2a1b2ad454aa/`
- レビュー: logic_review PASS（根拠 `ui-review/task_7f2d3ae80021/review.md`、findings なし）
- 状態: **全グループ実装・レビュー完了、browser_check/全テスト未実施**

#### 依存関係更新・セキュリティ対応（/update）グループ（実装・レビュー・全プロジェクト結合テスト・browser_check 完了）
- 対象6ファイル: `package.json`, `packages/frontend/package.json`, `packages/atpassport-extension/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `packages/frontend/src/lib/markdown-toc.ts`
- 直接更新: `@atcute/lex-cli` `^4.0.1`、`radix-ui` `^1.10.0`、extension の `vite` `^8.4.6` / `@vitejs/plugin-react` `6.4.0` / `lucide-react` `^1.96.0`
- overrides 引き上げ: `glob` `^15.0.15`、`minimatch` `^11.0.27`、`brace-expansion` `^5.1.6`、`vite` `^8.4.6`（実解決: `glob@15.0.15`、`minimatch@11.0.27`、`brace-expansion@5.1.6`、`path-scurry@4.1.6`、`@isaacs/nonrecursive-glob-match@1.1.13`）
- 維持: `eslint` / `@eslint/js` v9、`typescript` 5.9.3/6.0.3、`vitest` 4.1.12、`pnpm` 10.33.2、`react` 等の固定版、client `package.json`、patches 2件、`blockExoticSubdeps` / `minimumReleaseAge 10080` / `trustPolicy no-downgrade` / `allowBuilds`、その他 overrides
- 監査: `pnpm audit` exit 0・0件（旧5件解消、Dependabot #130〜#132 のローカル要因解消）。任意 override `cheerio>encoding-sniffer` は web-ext lint の既存 domutils override 不整合のため見送り、`whatwg-encoding@3.1.1` は既知の dev-only deprecation として記録
- `packages/frontend/src/lib/markdown-toc.ts`: `slugify` の先頭・末尾ハイフン除去を `startsWith` / `endsWith` + `slice` に置換し SonarCloud PR #122 `typescript:S8786` を解消（出力等価、空なら `section`）
- 検証: `pnpm audit` 0件、strict-peer install exit 0、frozen install exit 0、deprecated 基準3件→更新後3件（新規0）、`lex-cli check` exit 0・別出力先 generate 一致、client build/lint/typecheck/test 373件、frontend lint/typecheck/test 1126件/build 16/16（markdown-toc 修正後）、markdown-toc 限定テスト16件、extension lint/compile/test 49件/build Chrome+Firefox すべて exit 0
- 検証（最終）: 全プロジェクト結合テスト（frontend 全5プロジェクト 505件 = 443 passed / 62 skipped / 0 failed / 0 flaky〔chromium 89/12, firefox 81/20, webkit 81/20, Mobile Chrome 100/1, Mobile Safari 92/9〕、atpassport-extension chromium 4 passed、両コマンド exit 0、証跡 `ui-review/task_495bffb79163/`）。browser_check PASS（review-server 3002 起動→Seed投入→`/ja/about` の TOC 9件アンカー解決、`/ja/developers/guide` の TOC 14件、`/ja/handles`、`/ja/directory` を 1280x900 で実画面確認、画像6枚を目視、横溢れなし、コンソール error/warning 0、network 200、server 5xxなし、撮影後に停止確認、根拠 `ui-review/task_8bfd0a9f8132/`）
- レビュー: visual PASS（`ui-review/task_af11970d4a2b/review.md`）、impl_review PASS（初回指摘 frontend-post-slugify-verification の解消含む、`ui-review/task_5ea10b13d99b/review.md`）、design_review PASS（`ui-review/task_1d95c5a9bac1/design-rereview-3/review.md`）、browser_check PASS（`ui-review/task_8bfd0a9f8132/`）
- 残未実施: カバレッジ計装検証（環境変数付き実行の権限制約）、GitHub アラート最終再取得と #130〜#132 の fixed 判定（reviewer 権限制約、push 後再スキャン待ち）、deprecated 最終集合差スクリプト再実行（reviewer 権限制約、Task 2 時点で新規0）
- 状態: **実装・レビュー・全プロジェクト結合テスト・browser_check 完了**（全プロジェクトのブラウザ結合テスト・browser_check は実施済み。カバレッジ計装検証（環境変数付き実行の権限制約）、GitHub アラート最終再取得と #130〜#132 の fixed 判定（reviewer 権限制約、push 後再スキャン待ち）、deprecated 最終集合差スクリプト再実行（reviewer 権限制約、Task 2 時点で新規0）は残未実施）

### Phase 5: Mantine 撤去・検証
- [x] `--mantine-*` 残存参照の置換（`globals.css` / CSS Modules 8 ファイル / TSX インライン） — ui_impl 全11バッチで完了。`packages/frontend/src` に `@mantine` / `--mantine-` / `mantine-color-scheme` の残存なし
- [x] CSS Modules の `light-dark()` と `:root.dark { color-scheme: dark; }` の整合確認 — 静的確認済み（`globals.css` の `:root { color-scheme: light }` / `:root.dark { color-scheme: dark }` と各 CSS Modules の `light-dark()` を維持。実画面確認は未実施）
- [x] `layout.tsx` から MantineProvider / Mantine CSS import / `MantineScript` / `Notifications` を削除
- [x] `MantineThemeProvider.tsx`, `MantineScript.tsx`, `MantineThemeProvider.test.tsx` 削除
- [x] `src/lib/csp.ts` 更新（next-themes の inline script nonce、Mantine 向け style nonce / get-nonce 整理） — 6a の `ThemeScript` `data-atpassport-theme-init` と `patches/react-style-singleton@2.2.3.patch` で nonce 優先取得・`getNonce` フォールバックを実装
- [x] 依存削除: `@mantine/core`, `@mantine/hooks`, `@mantine/notifications`, `@emotion/react`, `@emotion/styled`, `postcss-preset-mantine`, `postcss-simple-vars`, `get-nonce` — 8 依存を `packages/frontend/package.json` から削除。`get-nonce` は直接依存から削除し、`react-style-singleton` 経由の推移依存（`pnpm-lock.yaml` の `get-nonce@1.0.1`）のみ残存
- [x] `postcss.config.mjs` から Mantine preset を削除し、Tailwind preflight を有効化 — `@tailwindcss/postcss` のみに整理、`globals.css` の `@import "tailwindcss";`（preflight 含む）で有効化
- [x] `packages/frontend/src` / `package.json` / `postcss.config.mjs` に `@mantine` / `--mantine-` / `mantine-color-scheme` / 旧 Cookie（`mantine-color-scheme-value`）の残存なし（`pnpm-lock.yaml` にも Mantine / Emotion / `postcss-preset-mantine` / `postcss-simple-vars` なし）
- [x] `grep -r "@mantine\|--mantine-\|mantine-color-scheme" packages/frontend` が 0 件 — E2E spec 5 ファイル（`e2e/theme.spec.ts`, `e2e/mobile.spec.ts`, `e2e/basic.spec.ts`, `e2e/developers.spec.ts`, `e2e/a11y.spec.ts`）の旧 Mantine 期待・Cookie 参照を除去した後、ソース・設定・E2E spec で 0 件を確認（旧ビルド成果物の `.next*` / `.open-next` は対象外）
- [x] E2E spec 更新（`e2e/theme.spec.ts`, `e2e/mobile.spec.ts`, `e2e/basic.spec.ts`, `e2e/a11y.spec.ts`, `e2e/developers.spec.ts`） — 旧 Mantine 期待・Cookie を除去し、`html.dark` class / localStorage `theme` へ更新済み（`developers.spec.ts` の既存差分所有者調整を含む）。注記: `a11y.spec.ts` の `settleTheme` で有限アニメーション完了待ち、`boarding.spec.ts` の `goBack` 後待機と `DirectoryClient.tsx` の `replaceDirectoryUrl`（Next history patch 未インストール時の `history.state` 保持）、`boarding.spec.ts` の serial グループに `timeout: 90_000` を設定
- [x] `pnpm --filter frontend test`（104 files / 1087 tests pass）、`pnpm --filter frontend lint`（exit 0）、`pnpm --filter frontend exec tsc --noEmit`（exit 0）
- [ ] `pnpm --filter frontend build`（production build）— 初回 browser_check 用の production build は実施済み。CSP nonce 修正（`TopLoader.tsx` / `layout.tsx`）後の最終 production 再ビルドは未実施
- [ ] browser_check（実画面確認: production CSP とスクロールロック確認）— 初回 browser_check で `csp-nonce-mismatch-after-locale-switch` を検出（同一 Document 内の言語切替後に NextTopLoader の `#nprogress` style が新しい RSC nonce を使い `style-src-elem` 違反）。新規 `packages/frontend/src/components/TopLoader.tsx` と `layout.tsx` 変更で Document の `script[data-atpassport-theme-init].nonce` を優先する修正を実施し、visual 再レビュー PASS（`ui-review/task_0d4c2b6d3f62/`）・impl_review PASS（`ui-review/task_89e575eb906f/`）。最終 browser_check（production 再ビルド・再起動後の CSP / スクロールロック / テーマ matrix / 画面確認）は未完了
- [x] E2E 実行（ユーザー承認後、全プロジェクト） — 全5プロジェクト 505件。最終結果 443 passed / 62 skipped / 0 failed / 0 did not run（全5プロジェクト再実行 `ui-review/task_6cc4c975b43e/` は 434 passed / 1 failed / 62 skipped / 8 did not run、Mobile Safari のフレーク1件を単一プロジェクト再実行 `ui-review/task_ee65c36c413c/` で 92 passed / 9 skipped により補完。e2e_review `ui-review/task_1677cb1e42de/` が同一コミットで全505件 green・追加 E2E 不要と確認）
- [x] visual 静的コードレビュー（ui-designer）: ui_fix 後の限定再レビュー PASS（`ui/dropdown-menu`・`dialog`・`select`・`sheet`・`card`・`alert`・`popover` に `border-border`、`ui/input`・`textarea` を `text-base sm:text-sm`、`VerifyDomainStepper` の DNS 欄に `sm:text-xs`）
- [x] impl_review（expert-reviewer）PASS、ui_logic_review（reviewer）PASS（新フローでは UI グループは impl_review PASS 後に ui_logic_review を挟まず spec だが、本 Run では実施済み）
- [ ] ui-designer 実画面最終レビュー（`browser_check` 未実施）— CSP nonce 修正後の visual 再レビューは PASS（`ui-review/task_0d4c2b6d3f62/`）。最終 `browser_check` は未実施
- [x] ユーザー UI 承認（承認済み、E2E 実行済み）
- [ ] 最終報告 — 未完了（最終 browser_check PASS 後に実施。最終 browser_check PASS と最終報告が揃うまで Phase 5 完了扱いにしない）
- 実装サマリ（ui_impl 全11バッチ + ui_fix + 6a + CSP nonce 修正）:
  - 8 依存削除（`@mantine/core`, `@mantine/hooks`, `@mantine/notifications`, `@emotion/react`, `@emotion/styled`, `postcss-preset-mantine`, `postcss-simple-vars`, `get-nonce`）、`postcss.config.mjs` から Mantine preset 削除・Preflight 有効化
  - `layout.tsx` の Mantine 撤去、`ThemeProvider` / `ThemeScript` / `src/lib/theme-script.ts` / `src/lib/csp.ts` / `globals.css` / `AssociationList.module.css` / `Header` / `PassportBook` / `ui/table` 等の更新、テスト更新、`MantineThemeProvider.test.tsx` 等の削除
  - 6a: `ThemeScript.tsx` に `data-atpassport-theme-init` 追加、`patches/react-style-singleton@2.2.3.patch`（es5 / es2015 / es2019 で `script[data-atpassport-theme-init]` の nonce 優先・`getNonce` フォールバック）、`pnpm-workspace.yaml` の `patchedDependencies` と `pnpm-lock.yaml` 更新
  - CSP nonce 修正（初回 browser_check 検出 `csp-nonce-mismatch-after-locale-switch`）: 新規 `packages/frontend/src/components/TopLoader.tsx`（Document の `script[data-atpassport-theme-init].nonce` を優先し、未取得時は props の nonce にフォールバック）、`layout.tsx` で `NextTopLoader` 直接呼び出しを `TopLoader` に置換（色 `#58A7F6`・スピナー非表示・高さ 3px を維持）
  - E2E spec 更新: 5 ファイル（`e2e/theme.spec.ts` / `e2e/mobile.spec.ts` / `e2e/basic.spec.ts` / `e2e/a11y.spec.ts` / `e2e/developers.spec.ts`）を `html.dark` class / localStorage `theme` へ更新、`a11y` の `settleTheme`、`boarding` の `goBack` 後待機・`timeout: 90_000`、`DirectoryClient.tsx` の `replaceDirectoryUrl`（Next history patch 未インストール時の `history.state` 保持）
  - 検証: `pnpm --filter frontend test` 104 files / 1087 tests pass、`lint` exit 0、`tsc --noEmit` exit 0。E2E は全5プロジェクト 505件で最終 443 passed / 62 skipped / 0 failed / 0 did not run。production build は初回確認済み、CSP nonce 修正後の最終再ビルドは未実施
- レビュー: visual は静的コードレビュー（ui_fix 後の限定再レビュー PASS、CSP nonce 修正後の visual 再レビュー PASS）、impl_review（expert-reviewer）PASS（CSP nonce 修正後の再レビュー含む）、ui_logic_review（reviewer）PASS、e2e_review（reviewer）PASS（同一コミットで全505件 green・追加 E2E 不要）。最終 browser_check は未実施
- 未完了・保留: 最終 production 再ビルド、最終 browser_check（production 再ビルド・再起動後の CSP / スクロールロック / テーマ matrix / 画面確認）、最終報告。UI 承認・E2E 実行済み（443 passed / 62 skipped / 0 failed / 0 did not run）。**最終 browser_check PASS と最終報告が揃うまで Phase 5 完了扱いにしない**
- 注: `get-nonce` は直接依存から削除済みで、`react-style-singleton` 経由の推移依存のみ残存（`pnpm-lock.yaml` の `get-nonce@1.0.1`）。`packages/frontend` のソース・設定・E2E spec に旧 Mantine 参照 / 旧 Cookie（`mantine-color-scheme`）は残存しない

## 6. 既知のリスクと対策

| リスク | 対策 |
| --- | --- |
| 既存未コミット変更との衝突（directory, developers/verify） | Phase 0 で確定してから着手。同一ファイルは未コミット解消後にのみ移行 |
| Tailwind preflight と Mantine の共存崩れ | 共存中は preflight 無効。Phase 5 で有効化して全ページ確認 |
| unlayered 既存 CSS が Tailwind utilities より優先される | 移行時に既存 CSS との重複を整理。必要ならレイヤー設計を ui-designer が判断 |
| `light-dark()` と `color-scheme`、E2E の属性/localStorage 依存 | `:root.dark { color-scheme: dark; }` を維持。E2E は承認後更新 |
| CSP nonce とテーマスクリプト | 自前 `ThemeScript` に nonce を渡す。Mantine 撤去後に style-src を見直し |
| 通知 57 箇所の loading/update 意味論 | sonner の id + loading/success/error へ直接置換し、テストで回帰確認 |
| テスト 14 ファイルの Mantine モック | ロール/テキスト中心のアサーションへ書き換え |
| アクセシビリティ・コントラストの回帰 | 調整済みの値（gray.6, orange.9, dimmed 等）をトークンへ移植し、既存 a11y テストで確認 |

## 7. 変更履歴

- 2026-12-31: 初版作成（feat/v1.1.0/spec.md、Phase 0 開始）
- 2026-12-31: Phase 0 に「パイロット移行とトークン確定」を追記
- 2026-12-31: 現状課題と 4.8 デザインガードレール、Phase 0 の策定タスクを追記
- 2026-12-31: パイロット対象をトップページ（`/[locale]/page.tsx` + Header / Footer）に変更
- 2026-12-31: Phase 0/1 の進捗更新（Phase 1 基盤完了・reviewer PASS、パイロット実装開始）
- 2026-12-31: パイロット実装・ui-designer 再レビュー PASS を記録（ユーザー画面確認待ち、E2E 未実施）
- 2026-12-31: トップページ残箇所の移行・ヘッダー初期表示修正・ダークフラッシュ修正を記録（ユーザー最終画面確認待ち、E2E未実施）
- 2026-12-31: ページ別進捗表を追加し、トップページ（home / 共通シェル）を完了に更新
- 2026-12-31: handles ページの移行着手を記録（ページ別進捗に追加、進行中）
- 2026-12-31: handles ページ移行完了（reviewer Round 2 PASS、ui-designer 実画面レビュー OK、expert 最終レビュー後に最終2点修正、単体 97 files / 894 tests pass、E2E 全5プロジェクト pass）
- 2027-01-01: 静的コンテンツ系グループ（about / terms / privacy / developers/guide / error / not-found / global-error）移行: 実装・レビュー完了（ui-designer 実画面レビュー修正後 OK、expert 実装レビュー2往復、通常 reviewer PASS）、単体 98 files / 910 tests pass。UI確認待ち・E2E未実施
- 2027-01-01: guide 2ペイン目次（TOC）追加: 設計（expert 2往復＋reviewer PASS）、実装 Batch 1〜3 完了（`unified` / `remark-parse` 直接依存追加、`markdown-toc.ts`、`TableOfContents.tsx`、`StaticArticle` toc、guide 統合、テスト追加）。ui-designer 一時レビュー待ち・E2E未実施。全件再検証とスクリーンショット撮影は一旦中断
- 2027-01-01: Phase 2 完了・spec 整合追記: D1〜D7 案 A 確定（D1 `AuthSuggestedAccountItem` 削除、D7 `useDisclosure` → `useState(false)` 等）、通知 3 ファイル 31 呼び出しの sonner 置換、共通コンポーネント 5 件移行、関連テスト更新、ui-designer visual 実画面レビュー PASS、expert-reviewer 実装レビュー PASS（単体 104 files / 1004 tests pass、`tsc` 成功、`lint` エラー 0）。あわせて Phase 0 完了（デザイン仕様確定・残課題確認済み）、`feat/design-system.md` 参照修正、Phase 1 テーマ記述を自前 `ThemeProvider` / `ThemeScript` / localStorage キー `theme`（next-themes 依存なし）へ整合、§2 に UI Review 成果物の保存先ルール（`ui-review/{task-id}/`）を追記
- 2027-01-01: Phase 4 残り画面グループ（example / developers/verify/mock-pds / authentication / share/[token] / add / directory / directory/[domain] / developers/verify）移行: 設計書7件、ui_impl 19タスク＋ui_fix 8タスク＋review_fix 1タスク、ui-designer 実画面レビュー（visual 指摘修正 9件）、impl_review（expert-reviewer）PASS、ui_logic_review（reviewer）PASS。対象ページ内の Mantine 残存なし。検証は各実装・修正時の対象 Vitest / tsc / eslint pass（フル E2E・フルテストスイートは未実行）。ページ別進捗表・4-0 / 4-1 / 4-2・状態行を更新。UI確認待ち・E2E未実施
- 2027-01-01: Phase 5（Mantine 撤去・検証）の実装・レビュー結果を反映: ui_impl 全11バッチ＋ui_fix＋6a（8 依存削除、`postcss.config.mjs` の Mantine preset 削除・Tailwind Preflight 有効化、`layout.tsx` の Mantine 撤去、`ThemeProvider` / `ThemeScript`（`data-atpassport-theme-init`）/ `theme-script` / `csp` / `globals.css` / `AssociationList.module.css` / `Header` / `PassportBook` / `ui/table` 等の更新、テスト更新・`MantineThemeProvider.test.tsx` 等削除、`patches/react-style-singleton@2.2.3.patch` と `pnpm-workspace.yaml` / `pnpm-lock.yaml` 更新）。検証は `pnpm --filter frontend test` 104 files / 1087 tests pass、`lint` exit 0、`tsc --noEmit` exit 0 で production build は未実行。visual 静的コードレビュー（ui_fix 後の限定再レビュー PASS）、impl_review（expert-reviewer）PASS、ui_logic_review（reviewer）PASS（新フローでは UI グループは impl_review PASS 後に ui_logic_review を挟まず spec だが、本 Run では実施済み）。`get-nonce` は直接依存から削除し `react-style-singleton` 経由の推移依存のみ残存、`packages/frontend` のソース・設定に旧 Mantine 参照 / 旧 Cookie（`mantine-color-scheme`）の残存なし。未完了: production build、browser_check（production CSP・スクロールロック確認）、ユーザー UI 承認、E2E spec 更新 5 ファイル（`developers.spec.ts` の既存差分所有者調整を含む）、全プロジェクト E2E、最終報告。UI 承認・E2E 未実施のため Phase 5 完了扱いにしない
- 2027-01-02: Phase 5 E2E 完了・CSP nonce 修正・最終 browser_check 待ちを反映:
  - E2E spec 更新 5 ファイル（`e2e/theme.spec.ts`, `e2e/mobile.spec.ts`, `e2e/basic.spec.ts`, `e2e/a11y.spec.ts`, `e2e/developers.spec.ts`）を完了（旧 Mantine 期待・Cookie を除去し `html.dark` class / localStorage `theme` へ更新）。`a11y.spec.ts` の `settleTheme`（有限アニメーション待ち）、`boarding.spec.ts` の `goBack` 後待機と `DirectoryClient.tsx` の `replaceDirectoryUrl`（Next history patch 未インストール時の `history.state` 保持）、`boarding.spec.ts` serial グループの `timeout: 90_000` を注記。旧 Mantine 参照 / 旧 Cookie はソース・設定・E2E spec で 0 件
  - 全5プロジェクト E2E を完了: 505件で最終 443 passed / 62 skipped / 0 failed / 0 did not run（全5プロジェクト再実行は 434 passed / 1 failed / 62 skipped / 8 did not run、Mobile Safari のフレーク1件を単一プロジェクト再実行 92 passed / 9 skipped で補完。e2e_review が同一コミットで全505件 green・追加 E2E 不要と確認）
  - 初回 browser_check で `csp-nonce-mismatch-after-locale-switch`（同一 Document 内の言語切替後に NextTopLoader の `#nprogress` style が新しい RSC nonce を使い `style-src-elem` 違反）を検出。新規 `packages/frontend/src/components/TopLoader.tsx` と `layout.tsx` 変更で Document の `script[data-atpassport-theme-init].nonce` を優先する修正を実施し、visual 再レビュー PASS・impl_review PASS 済み
  - ユーザー UI 承認・E2E 実行済みを記録。最終 production 再ビルドと最終 browser_check（CSP / スクロールロック / テーマ matrix / 画面確認）、最終報告は未完了のため `[ ]` のまま。**最終 browser_check PASS と最終報告が揃うまで Phase 5 完了扱いにしない**
- 2027-01-02: E2E レビュー用の populated 状態確認基盤（開発・レビュー用ツールと手順）を追加。Mantine 移行仕様・Phase 5 の記載に変更なし:
  - `packages/frontend/scripts/e2e-review-server.mjs`、`packages/frontend/package.json` の `e2e:review-server` / `e2e:review-server:stop`（エイリアス `review-server` / `review-server:stop`）、ルート `AGENTS.md`・`packages/frontend/AGENTS.md` を追加。`E2E_TEST=true`・`E2E_COVERAGE=false`・`NODE_ENV=development` で `next dev` を起動し、既定ポート 3001（使用中は空きポートへ自動選択、予約ポート 3111/3115 は拒否）、HTTP 準備完了後にデタッチ。状態・ログ・PID は `ui-review/e2e-review-server/` に保存し、`--stop` はスクリプトが管理する `next dev` のみ停止する（他プロセスや production の `3115` は停止しない）
  - `packages/frontend/src/app/api/e2e/seed/route.ts` と単体テスト `__tests__/route.test.ts` を追加。`E2E_TEST=true` かつ `NODE_ENV !== "production"` のときのみ有効（それ以外は 404）で、ハンドル2件（`@bsky.app` / `@jay.bsky.social`）、エクスプレスパス（有効・対象 `did:plc:jay`）、固定共有トークン `e2e-review-share-token`（有効期限24時間）を冪等投入し、セッション Cookie を発行して `/ja/handles` へ 307 リダイレクトする（`?format=json` で結果 JSON、単体 8 tests pass）
  - `packages/frontend/vitest.config.mts` の `exclude` に `e2e/**` を追加（Playwright spec を Vitest 対象外に）。レビュー成果物の保存先は従来どおり `ui-review/{task-id}/`（review server の状態ファイルのみ `ui-review/e2e-review-server/`）
- 2027-01-02: browser_check 指摘修正（共有ダイアログ `share-dialog-content-overflow` の横オーバーフロー）を反映。仕様変更なし:
  - `packages/frontend/src/components/ui/dialog.tsx` の `DialogContent` に `grid-cols-[minmax(0,1fr)]` を追加し、`packages/frontend/src/components/ShareModal.tsx` に幅制約を追加。visual / impl_review PASS。E2E review server による populated 状態（ハンドル・共有トークン投入済み）で実画面確認済み
- 2027-01-02: UI改善グループ（本文幅・/about目次・開発者ポータル・トースト）の確定仕様を反映（設計書 `ui-review/task_3cf9df0c843c/ui-improvements-design.md`）。`src/lib/page-layout.ts`（`PAGE_CONTAINER_BASE` / `DEFAULT` / `COMPACT` / `FOCUSED_CARD` / `PROSE_CARD`）による全ページ横幅の `max-w-6xl px-4 sm:px-6` 統一（法務 `max-w-3xl` 等の意図は維持）、`/about` への TOC 追加（`depthMap { 1: 2, 2: 3 }` で 9 件・FAQ 除外、`StaticArticle` / `TableOfContents` 共通化、モバイル折りたたみ・`hashchange` 常時購読・`reevaluatePinAndSync`・選択後フォーカス・`Escape` 復帰条件）、開発者ポータル（見出し `data-focus-ring` 入力種別判定・画面外見出しスクロール・4 状態 `current` / `completed` / `skipped` / `upcoming`・Button 無効時 opacity 排他・44px 実タップ領域カード）、トースト（既定 `bottom-left`・`resolveDesktopOffset` / `resolveMobileOffset` による安全域下限と左右非対称合成・同一 ID 更新維持）。変更ファイルは本番 18（新規 1・変更 17）＋単体テスト 7。検証は単体テスト 9 ファイル 206 件・`tsc --noEmit`・eslint・visual PASS・impl_review PASS、`browser_check`・全 E2E は未実施で後続
- 2027-01-02: Semgrep 非リテラル RegExp 警告修正グループの確定仕様を反映。対象3ファイル（`packages/frontend/e2e/a11y.spec.ts` の `settleTheme` を `THEME_CLASS` リテラル表 `light` / `dark` へ、`packages/frontend/e2e/directory-filters.spec.ts` の `openFilterPopover` を `FILTER_TRIGGER_NAME` リテラル表 `カテゴリ` / `タグ` へ、`packages/frontend/src/components/__tests__/AuthAccountItem.test.tsx` の `menuButtonName` を `` `manage_account @${handle}` `` 文字列返却へ）で動的 `new RegExp` を廃止し、挙動維持のまま非リテラル RegExp 警告を解消。検証は3ファイルに `new RegExp` 残存なし・eslint（e2e 2ファイルエラー0、`AuthAccountItem.test.tsx` は設定上 ignore 対象）・`tsc --noEmit` pass・`AuthAccountItem.test.tsx` 9 tests pass・E2E 未実行、logic_review PASS（根拠 `ui-review/task_b84b005f4427/review.md`）。`e2e/theme.spec.ts` / `e2e/mobile.spec.ts` / `e2e/basic.spec.ts` の残存 `new RegExp` は本グループ範囲外のため未変更
- 2027-01-02: SonarCloud 重複コード削減 PR #122 グループ（S1〜S6）の確定仕様を反映。`packages/frontend/src/` の既存13ファイル＋新規共通化4ファイル（`app/[locale]/directory/filter-popover-shared.ts`, `components/association-item-shared.tsx`, `lib/static-page.tsx`, `app/[locale]/developers/verify/portal-shared.tsx`）で重複コードを削減（S1 フィルタポップオーバー: 幅 360/300px・ARIA/キーボード/フォーカス維持、S2 Association/Auth 行: アバター/メニュー/削除ダイアログ共通化、S3 privacy/terms/about: TOC/SEO/表示維持、S4 DomainList/DeveloperPortal: 44px タップ領域/ARIA/toast 維持、S5 app-access/db・S6 security/verification-fetch: 内部ヘルパー化で DynamoDB 条件/エラー名/SSRF 防御/エラー文言維持）。検証は各バッチの限定単体テスト（S1 42件、S2 17件、S3 19件、S4 77件、S5 23件、S6 20件）・`tsc --noEmit` 成功・eslint 成功、E2E 未実行。logic_review PASS（根拠 `ui-review/task_1d6022b1ce92`, `task_d16cd80ece3a`, `task_4a5a2775f426`, `task_b155fa341b32`, `task_4ecd047f52e7` の review.md、静的確認中心）。ヘッダ状態行に本グループの完了状態を追記
- 2027-01-02: PR #122 静的解析指摘修正（Semgrep/SonarCloud）グループの確定仕様を反映。対象5ファイル（`packages/frontend/scripts/e2e-review-server.mjs` は `isManagedServer` の動的 `new RegExp` を廃止しリテラル正規表現 `/(?:^|\s)(?:-p|--port)(?:=|\s+)(\d+)(?=\s|$)/g` の数字キャプチャを `Number` 比較へ変更・`state.port` は整数かつ 1..65535 を検証・`execFileSync` の `ps` を固定絶対パス `/bin/ps`（`PS_BIN`）に変更して SonarCloud `javascript:S4036` を解消、`src/lib/markdown-toc.ts` は `/^-+|-+$/g` を `/^-+/` と `/-+$/` のアンカー付き2回置換へ分割し `typescript:S8786` を解消、`components/TableOfContents.tsx` と `app/[locale]/developers/verify/VerifyDomainStepper.tsx` は `parseFloat` を `Number.parseFloat` へ置換し `typescript:S7773` を解消、`components/AssociationItem.tsx` は非インタラクティブな `div` の JSX `onClick` を `ref` + `useEffect` のネイティブ click リスナーへ置換し `typescript:S6848` を解消（除外セレクタ・`touchSessionAction`・cleanup・DOM/class/data 属性/role/アニメーション/キーボード挙動を維持））。検証は限定単体テスト markdown-toc 16件・AssociationItem 8件・TableOfContents/VerifyDomainStepper 81件、`tsc --noEmit` 成功、`e2e-review-server.mjs` の `node --check` と `--status` 正常終了、E2E 未実行。logic_review PASS（根拠 `ui-review/task_d7d31bce0799/review.md`、findings なし）。ヘッダ状態行に本グループの完了状態を追記。なお本項目の spec 反映では `feat/v1.1.0/spec.md` 以外のファイルを変更していない
- 2027-01-02: Mobile Safari boarding フレーク修正（boarding.spec.ts:501）グループの確定仕様を反映。CI run 53259243078 の test & lint で Mobile Safari ステップが exit 1、`boarding.spec.ts` の 501 が flaky・524 が failed で、共通して `registerHandleViaUi` の「ハンドルを登録して始める」クリックで90秒タイムアウトとなっていた。原因は React hydration 完了前の `fill` により controlled input の値が再レンダー（checkbox click）で消え、submit ボタンが disabled のままになる競合。修正は `packages/frontend/e2e/boarding.spec.ts` のみで、`registerHandleViaUi` に `networkidle` 待ち、checkbox check の `toPass`、check 後の入力値と submit enabled 検証、未同期時の handle 再入力を追加（検証意図・アサーションは維持しアプリコード変更なし）。検証は eslint 成功、`tsc --noEmit` 成功、Mobile Safari 限定で対象テスト `repeat-each=10` が 10 passed、単一 spec の serial グループ全体 17 passed（証跡 `ui-review/task_2a1b2ad454aa/`）。logic_review PASS（根拠 `ui-review/task_7f2d3ae80021/review.md`、findings なし）。状態は全グループ実装・レビュー完了、browser_check/全テスト未実施。ヘッダ状態行に本グループの完了状態を追記。なお本項目の spec 反映では `feat/v1.1.0/spec.md` 以外のファイルを変更していない
- 2027-01-02: 依存関係更新・セキュリティ対応（/update）グループの確定仕様を反映。対象6ファイル（`package.json`, `packages/frontend/package.json`, `packages/atpassport-extension/package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `packages/frontend/src/lib/markdown-toc.ts`）。直接更新は `@atcute/lex-cli` `^4.0.1`、`radix-ui` `^1.10.0`、extension の `vite` `^8.4.6` / `@vitejs/plugin-react` `6.4.0` / `lucide-react` `^1.96.0`。overrides は `glob` `^15.0.15`、`minimatch` `^11.0.27`、`brace-expansion` `^5.1.6`、`vite` `^8.4.6` へ引き上げ（実解決: `glob@15.0.15`、`minimatch@11.0.27`、`brace-expansion@5.1.6`、`path-scurry@4.1.6`、`@isaacs/nonrecursive-glob-match@1.1.13`）。`eslint` / `@eslint/js` v9、`typescript` 5.9.3/6.0.3、`vitest` 4.1.12、`pnpm` 10.33.2、`react` 等の固定版、client `package.json`、patches 2件、`blockExoticSubdeps` / `minimumReleaseAge 10080` / `trustPolicy no-downgrade` / `allowBuilds`、その他 overrides を維持。`pnpm audit` は exit 0・0件（旧5件解消、Dependabot #130〜#132 のローカル要因解消）。任意 override `cheerio>encoding-sniffer` は web-ext lint の既存 domutils override 不整合のため見送り、`whatwg-encoding@3.1.1` は既知の dev-only deprecation として記録。`markdown-toc.ts` は `slugify` の先頭・末尾ハイフン除去を `startsWith` / `endsWith` + `slice` に置換し SonarCloud PR #122 `typescript:S8786` を解消（出力等価、空なら `section`）。検証は `pnpm audit` 0件、strict-peer install exit 0、frozen install exit 0、deprecated 基準3件→更新後3件（新規0）、`lex-cli check` exit 0・別出力先 generate 一致、client build/lint/typecheck/test 373件、frontend lint/typecheck/test 1126件/build 16/16（markdown-toc 修正後）、markdown-toc 限定テスト16件、extension lint/compile/test 49件/build Chrome+Firefox すべて exit 0。レビューは visual PASS（`ui-review/task_af11970d4a2b/review.md`）、impl_review PASS（`ui-review/task_5ea10b13d99b/review.md`、初回指摘1件解消含む）、計画は design_review PASS（`ui-review/task_1d95c5a9bac1/design-rereview-3/review.md`）。状態は実装・レビュー完了、全プロジェクトのブラウザ結合テスト・Istanbul計装・GitHubアラート最終再取得と fixed 判定・deprecated 最終集合差・browser_check は未実施。ヘッダ状態行に本グループの実装・レビュー完了を追記。なお本項目の spec 反映では `feat/v1.1.0/spec.md` 以外のファイルを変更していない
- 2027-01-02: 依存関係更新・セキュリティ対応（/update）グループの最終検証結果を反映。全プロジェクト結合テストは frontend 全5プロジェクト 505件（443 passed / 62 skipped / 0 failed / 0 flaky〔chromium 89/12, firefox 81/20, webkit 81/20, Mobile Chrome 100/1, Mobile Safari 92/9〕）・atpassport-extension chromium 4 passed で両コマンド exit 0（証跡 `ui-review/task_495bffb79163/`）。browser_check PASS（review-server 3002 起動→Seed投入→`/ja/about` TOC 9件アンカー解決、`/ja/developers/guide` TOC 14件、`/ja/handles`、`/ja/directory` を 1280x900 で実画面確認、画像6枚目視、横溢れなし、コンソール error/warning 0、network 200、server 5xxなし、撮影後停止確認、根拠 `ui-review/task_8bfd0a9f8132/`）。レビューは visual PASS（`ui-review/task_af11970d4a2b/review.md`）、impl_review PASS（初回指摘 frontend-post-slugify-verification 解消含む、`ui-review/task_5ea10b13d99b/review.md`）、design_review PASS（`ui-review/task_1d95c5a9bac1/design-rereview-3/review.md`）、browser_check PASS。残未実施はカバレッジ計装検証（環境変数付き実行の権限制約）、GitHub アラート最終再取得と #130〜#132 の fixed 判定（reviewer 権限制約、push 後再スキャン待ち）、deprecated 最終集合差スクリプト再実行（reviewer 権限制約、Task 2 時点で新規0）。本項目の反映では `feat/v1.1.0/spec.md` 以外のファイルを変更していない
