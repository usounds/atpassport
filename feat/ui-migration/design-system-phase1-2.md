# Mantine → shadcn/ui 移行デザイン仕様（Phase 1 整合・Phase 2 共通コンポーネント／通知／hooks）

- 管理場所: `feat/ui-migration/design-system-phase1-2.md`
- 作成日: 2027-01-01
- 工程: Phase 0 残課題「Phase 1・2 の移行デザイン仕様確定」（**ユーザー確定事項 D1〜D7 案A 確定・設計レビュー最終指摘反映済み**）
- 参照元（読取専用）: `feat/design-system.md`（パイロット確定仕様）、`feat/ui-migration/spec.md`（移行計画）、既移行実装（`Header`, `AssociationItem`, `AssociationList`, `AssociationListClient`, `PassportBook`, `RegisterForm`, `ExpressLoginSetting`, `ShareSection`, `ShareModal`, `useHandleActions`）
- 方針: `feat/design-system.md` のトーン・トークン・ガードレール（zinc ベース + `brand-navy` primary、単一 radius、4px グリッド、ボーダー主体・影は浮遊要素のみ、フォーカスリング統一、Tabler 16/18px・strokeWidth 1.75、gold はパスポートモチーフ面限定）を Phase 1 基盤および Phase 2 残存対象へ一貫適用する。機能・情報構造・a11y・i18n キー・リンク先・ビジネスロジックは維持する。

---

## 1. Phase 1 基盤デザイン仕様との整合確認

Phase 1 基盤（Tailwind CSS v4 / shadcn CLI v4 / 自前 `ThemeProvider` / `Toaster` / `test/utils.tsx`）と `feat/design-system.md` の照合結果、および Phase 2 実装と同時に揃えるべきプリミティブのギャップを確定する。

### 1.1 整合済み（維持する仕様）

| 領域 | 現状実装 | `feat/design-system.md` との整合 |
| --- | --- | --- |
| トークン定義（`globals.css`） | `:root` / `.dark` / `:root.dark { color-scheme: dark; }` / `@theme inline` に基本・brand・`success-*` / `warning-*` の subtle/border を定義済み（`destructive-*` の subtle/border は未定義） | 基本整合済み。Phase 2 で `destructive` Alert の light AA 確保のため `--destructive-subtle` / `--destructive-subtle-foreground` / `--destructive-border` と `@theme inline` マッピングを追加（§1.2） |
| preflight 無効下ベースリセット（`globals.css`） | `@layer base` に `a[class]`、`h1..p`、`ol/ul/menu`、`[data-slot]` 配下のリセットを定義済み | 一致（Markdown リンクの下線維持のため `a` → `a[class]` へ洗練済み） |
| テーマ基盤（`ThemeProvider.tsx`, `ThemeScript.tsx`, `theme-script.ts`） | 自前 Context + `useSyncExternalStore`、`localStorage['theme']`、`useServerInsertedHTML` + nonce、`ThemeSync` で Mantine + cookie 同期 | 一致（`next-themes` は削除済み。クライアント内 `<script>` 描画なし） |
| `Button`（`components/ui/button.tsx`） | `default` = `bg-brand-navy` 固定、`inverse` / `outline` / `secondary` / `ghost` / `destructive` / `link`、`sm/default/lg/icon`、`shadow-none`、`rounded-md`、`focus-visible:outline-hidden` | 一致（forced-colors 対応の `focus-visible:outline-hidden` を Phase 2 全要素の標準に採用する） |
| テスト基盤（`test/utils.tsx`） | `NextIntlClientProvider` + `ThemeProvider` + `MantineProvider` の共存構成、`ensureMatchMedia()` で `vi.resetAllMocks()` 耐性を確保 | 一致（共存期間中は維持） |

### 1.2 Phase 1 プリミティブの整合ギャップ（Phase 2 着手〜同時修正対象）

| ファイル | 現状 | 確定仕様（修正内容） | 根拠 |
| --- | --- | --- | --- |
| `app/[locale]/globals.css` | `destructive` の subtle/border トークン未定義。`.animate-slide-in` が unlayered で `@media (prefers-reduced-motion: reduce)` 未設定。Sonner 向け unlayered 上書きルール未定義 | **Phase 2 必須**: (a) `--destructive-subtle`（light `#fef2f2` / dark `#2c0b0e`）、`--destructive-subtle-foreground`（light `#b91c1c` / dark `#fca5a5`）、`--destructive-border`（light `#fecaca` / dark `#7f1d1d`）と `@theme inline` マッピングを追加。(b) unlayered `.animate-slide-in` に `@media (prefers-reduced-motion: reduce) { .animate-slide-in { opacity: 1; animation: none; } }` を追加（§1.3・§8）。(c) `layout.tsx` で静的 import した `sonner/dist/styles.css`（および開発環境の動的 `<style>`）を確実に上書きする unlayered ルール（`.toaster[data-sonner-toaster]` + `[data-sonner-toast][data-styled='true']` を含む完全高詳細度セレクタ：通常 (0,4,0)〜(0,6,0)、dark 用 `[data-sonner-theme='dark']` 込み (0,6,0)〜(0,7,0)〔(0,5,0) 以上〕、`[data-close-button]:hover` (0,6,0)/(0,7,0) > Sonner 既定 (0,5,0)、`[data-close-button]:focus-visible` (0,6,0) > Sonner 既定 (0,4,0)、折り畳み時非先頭トースト子要素の `visibility: hidden` 含む）を追加（§4.1） | light 薄赤地上の `#dc2626` が AA 4.5:1 未満（4.13:1）となる問題の解消、unlayered CSS による Tailwind v4 `@layer utilities`（`motion-reduce:animate-none`・Sonner `classNames`）無効化の防止、開発環境で後置される Sonner 動的 `<style>` との詳細度同点負けの防止、本番 CSP 下での Sonner 描画と不可視フォーカス防止の確保 |
| `components/ui/alert.tsx` | `variant` が `default` / `destructive` / `info` のみ。`AlertTitle` に `font-medium tracking-tight`、`destructive` が `bg-card` かつ説明文が `text-destructive/90` | `warning`（`border-warning-border bg-warning-subtle text-warning-subtle-foreground [&>svg]:text-warning`）と `success`（`border-success-border bg-success-subtle text-success-subtle-foreground [&>svg]:text-success`）を追加。`destructive` は `border-destructive-border bg-destructive-subtle text-destructive-subtle-foreground *:data-[slot=alert-description]:text-destructive-subtle-foreground [&>svg]:text-destructive` へ変更（light `#b91c1c` on `#fef2f2` = **5.91:1**、dark `#fca5a5` on `#2c0b0e` = **9.53:1**、アイコン `#dc2626` on `#fef2f2` = 4.41:1 / dark 6.54:1 で AA 達成。`text-destructive/90` の減衰を撤去）。`AlertTitle` を `text-sm font-semibold` に変更し `tracking-tight` を削除 | `bg-destructive/10 text-destructive` は light で 4.13:1（`#fef2f2` でも 4.41:1）と AA 4.5:1 未満のため `success`/`warning` と同じ subtle トークン体系で AA を確保。`AuthAccountList` / `RegisterForm` で `warning` が必要 |
| `components/ui/badge.tsx` | `default` / `secondary` / `outline` / `destructive` / `success` / `warning` / `on-brand` | `info`（`border-primary/20 bg-primary/10 text-primary`）を追加（AA: light 9.72:1 / dark 6.29–7.37:1） | `DirectoryClient` の選択中カテゴリ／タグチップ表現（`design-system.md` §1.3 の primary tint）および `ExampleAppClient` の情報バッジ（§3.6） |
| `components/ui/card.tsx` | `shadow-sm` が残存 | `shadow-none` へ変更 | `design-system.md` §4・§5（カード影廃止） |
| `components/ui/dialog.tsx` | `DialogContent` が `rounded-lg`、`DialogOverlay` が `bg-black/50` のみ | `DialogContent` を `rounded-xl`、`DialogOverlay` を `bg-black/50 dark:bg-black/60` へ統一 | `design-system.md` §4・§5（Dialog 角丸・dark overlay） |
| `components/ui/checkbox.tsx` | `focus-visible:outline-none` | `focus-visible:outline-hidden` へ統一（forced-colors 対応） | `button.tsx` の forced-colors 修正との整合 |
| `components/ui/dropdown-menu.tsx` | `variant="destructive"` の focus 背景が `bg-destructive/10`（light 時の赤文字 `#dc2626` 対比が約 4.1:1 で AA 4.5:1 未満） | `data-[variant=destructive]:focus:bg-destructive data-[variant=destructive]:focus:text-destructive-foreground`（light 4.8:1 / dark 6.1:1）へ統一し、アイコンも `text-current` に追従させる | `AssociationItem.tsx` の既存 AA 対応と共通化 |
| `components/ui/sonner.tsx` | `--normal-*` と `theme` のみ。`position` / `closeButton` / `icons` / セマンティック装飾 / 閉じるボタン訳なし。`layout.tsx` に `sonner/dist/styles.css` の静的 import なし | §4（通知仕様・D4 確定済み）に基づき Tabler `icons`、`position="top-right"`、`closeButton` 有効、`resolvedTheme` 同期、`Escape` 押下時の非先頭トースト配下からのフォーカス退避を設定する。`closeButtonAriaLabel` は `sonner@2.0.8` の `ToasterProps` に無く `ToastOptions` のみの定義であるため、`sonner.tsx` のラッパー型を `ToasterProps & { closeButtonAriaLabel?: string }` へ拡張して `...props` から分離し `toastOptions.closeButtonAriaLabel` へ橋渡しする（`layout.tsx` から既存 6 言語訳 `Directory.filter_close` を注入）。あわせて本番 CSP 対応のため `layout.tsx` で `./globals.css` より前に `import 'sonner/dist/styles.css'` を静的 import し、`globals.css` の高詳細度 unlayered 完全セレクタ（§4.1）で Sonner 既定 CSS を確実に上書きする | Phase 2-2 通知置換の前提基盤（本番 CSP による非 nonce 動的 `<style>` 拒否時のスタイル欠落回避〔動的 `<style>` ブロック時の CSP 違反エラー残課題は §8-6〕、開発環境での動的 `<style>` 後置および Tailwind v4 `@layer utilities` 負け回避、折り畳み時不可視フォーカス防止を含む） |

### 1.3 フォーカスリング・アイコン・共存 CSS の共通ルール（Phase 2 適用）

- **フォーカスリング標準**: 全インタラクティブ要素で `focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background` を使用する（`PassportBook` 紙面上の要素は `focus-visible:ring-offset-brand-paper dark:focus-visible:ring-offset-card` を可とする）。
- **アイコン標準**: `@tabler/icons-react` に統一（`size={16}` インライン・メニュー項目・Alert・トースト、`size={18}` ボタン・icon button・強調見出し横、`strokeWidth={1.75}` 固定、装飾アイコンは `aria-hidden="true"`）。`FirstUseNotice` の `lucide-react` `Globe` は Tabler `IconWorld`（`size={16}`, `strokeWidth={1.75}`）へ統一する（例外として既存維持するモチーフ固有 SVG は、`AuthAccountList.tsx` の出発演出 `lucide-react` `Plane` / `Globe`、および `PassportCard.tsx` の `lucide-react` `Pause` / `Plane` / `UserRound`）。
- **unlayered CSS 干渉の回避（Phase 2 必須）**:
  - `globals.css` の `.picker-item` は unlayered の `background-color: transparent !important` を持つため、hover 背景を使う移行済みコンポーネント（`AuthAccountItem` 等）には付与しない。
  - `globals.css` の `.animate-slide-in` は unlayered の `opacity: 0; animation: slideInLeft 0.5s ease-out both;` を持つため、Tailwind CSS v4 の `@layer utilities` に属する `motion-reduce:animate-none` では上書きできない。**Phase 2 必須** として `globals.css` の `.animate-slide-in` 直下に unlayered の `@media (prefers-reduced-motion: reduce) { .animate-slide-in { opacity: 1; animation: none; } }` を追加し、`AssociationItem` / `AuthAccountItem` 双方で reduced-motion を確実に有効化する（§8 項目 2）。
  - `sonner@2.0.8` は実行時に `nonce` なしの `<style>` 要素を `<head>` へ動的挿入（`__insertCSS()`）するため、本番 CSP（`style-src 'self' 'nonce-...'`）下では同梱 CSS が拒否される。そのため `app/[locale]/layout.tsx` で `./globals.css` より前に `import 'sonner/dist/styles.css'` を静的 import して描画・レイアウト適用を担保したうえで、同 CSS が `@layer` を持たない unlayered CSS である点および開発環境では動的 `<style>` が `globals.css` より後置される点に対処し、`toastOptions.classNames` の Tailwind ユーティリティ頼みにせず `globals.css` の unlayered 高詳細度完全セレクタ（`.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] ...`、§4.1）で確実に上書きする（※静的 import 後も `__insertCSS()` 自体はクライアント評価時に実行されるため、本番 CSP 下でブロックされる動的 `<style>` の CSP 違反エラーは §8-6 の残課題として追跡する）。

---

## 2. Phase 2 対象一覧と完了・未移行の整理

| 区分 | 対象 | 現状 | 本書での扱い |
| --- | --- | --- | --- |
| 共通コンポーネント（完了済み） | `PassportBook`（`refreshed`）, `ExtensionSection`, `AssociationList`, `AssociationListClient`, `AssociationItem`, `RegisterForm`, `ExpressLoginSetting`, `ShareSection`, `ShareModal` | 移行済み（handles / パイロット完了） | デザイン基準・整合先として参照（変更しない） |
| 共通コンポーネント（未移行・移行対象 5 件 + 削除 1 件） | 移行対象: `AuthAccountItem`, `AuthAccountList`, `FirstUseNotice`, `CancelReturnLink`, `CustomBadge`<br>削除対象（D1 確定）: `AuthSuggestedAccountItem`（未参照） | Mantine 依存あり | **§3 で移行デザイン仕様（5 件）および削除方針（`AuthSuggestedAccountItem`）を確定** |
| 通知（3 ファイル / 31 呼び出し・D1 確定） | `AuthAccountList` (1), `AddHandleClient` (3), `DeveloperPortal` (27)（`AuthSuggestedAccountItem` の 2 呼び出しは D1 案A 確定により削除対象） | `@mantine/notifications` 使用中（`useHandleActions`, `ExpressLoginSetting` は完了済み。`layout.tsx` の `<Notifications />` とパッケージ撤去は Phase 5） | **§4 で `<Toaster>` 仕様と置換規約を確定** |
| hooks（残存 1 箇所） | `useDisclosure`（`AuthAccountItem` のみ残存） / `useDebouncedCallback`（完了） / `useHandleActions`（完了） | `AuthAccountItem` のみ `@mantine/hooks` 使用（Phase 2 で直接利用ゼロ、パッケージ撤去は Phase 5） | **§5 で置換方針と UI 表現規約を確定** |

---

## 3. Phase 2 共通コンポーネント移行デザイン仕様

### 3.1 `AuthAccountItem`（`packages/frontend/src/components/AuthAccountItem.tsx`）

`AssociationItem`（handles 移行済み）と同一のパスポート台帳行デザインを共有しつつ、「行クリックによるアカウント選択（認証実行）」のインタラクションを備える。

#### レイアウト・構造
- **外側ラッパー**:
  - `selected ? undefined : \`animate-slide-in stagger-${Math.min(index + 1, 10)}\`` を維持する。reduced-motion 無効化は unlayered `.animate-slide-in` が Tailwind `@layer utilities`（`motion-reduce:animate-none`）に勝ってしまうため、`globals.css` の unlayered `@media (prefers-reduced-motion: reduce)` ルール（Phase 2 必須・§1.3・§8）で担保する。
- **行コンテナ**:
  - `data-auth-account-row`、`data-auth-account-did={item.did}` を付与し、削除成功後のフォーカス復帰探索（§3.2）の対象にする。
  - `relative flex items-center gap-1 px-1.5 py-1 sm:px-2`（行内部のフォーカスリングが `PassportBook` の `overflow-hidden` でクリップされないよう外側に 6–8px の余白を確保し、内側の選択ボタン余白と合算して `AssociationItem` と同等の視覚インセット `px-4 py-3 sm:px-5` へ厳密に揃える：モバイル `px-1.5` [6px] + `px-2.5` [10px] = 16px [`px-4`]、`py-1` [4px] + `py-2` [8px] = 12px [`py-3`]、`sm:` 以上 `sm:px-2` [8px] + `sm:px-3` [12px] = 20px [`sm:px-5`]）。
  - **`.picker-item` クラスは使用しない**（unlayered `!important` による hover 背景阻害を防ぐ）。
- **選択領域（左〜中央・メインボタン）**:
  - 旧 `<UnstyledButton component="div" role="button" tabIndex={0}>` + `<Card>` を **ネイティブ `<button type="button">`** に置換する。管理メニューは兄弟要素のためボタンの入れ子は発生しない。
  - アクセシブルネーム（**§7 D6 案A 確定済み**）: 旧英語ハードコード `aria-label={\`Select ${item.handle}\`}` は廃止し、`useId()` で生成した表示名 ID（`displayNameId`）とハンドル ID（`handleId`）を参照する **`aria-labelledby={\`${displayNameId} ${handleId}\`}`** を付与する（`data-testid="auth-account-select"` は維持）。表示名（`displayName`）＋`@{item.handle}` がそのままアクセシブルネームとなるため、新規 i18n キーを追加せずに WCAG 2.5.3（Label in Name）準拠と多言語での自然さを両立する（`PDS: {pdsHostname}` は名前を冗長にしないため `aria-labelledby` には含めない）。
  - クラス: `flex min-w-0 flex-1 appearance-none items-center gap-3 rounded-md border-0 bg-transparent px-2.5 py-2 text-left transition-colors duration-150 hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-brand-paper disabled:pointer-events-none sm:px-3 dark:focus-visible:ring-offset-card`
  - **アバター**: shadcn `Avatar` `className="size-10 shrink-0 rounded-md"`（40px、`AssociationItem` と統一。旧 46px を廃止）、`AvatarImage`（`alt=""`）、`AvatarFallback className="rounded-md bg-muted text-sm font-semibold text-muted-foreground"`（`displayName.trim().charAt(0).toUpperCase()`）。
  - **テキスト階層**（`<button>` は `flex items-center gap-3` の横並びコンテナであり、内部を正当な HTML5 フレーズ要素に保つため、表示名・ハンドル・PDS の 3 `<span>` を **`<span className="flex min-w-0 flex-1 flex-col">`** の縦積みラッパーで包む）:
    - 表示名: `<span id={displayNameId} className="block truncate text-base leading-normal font-semibold text-foreground">{displayName}</span>`（`truncate` で 1 行省略、旧 `fw={700}` → `semibold`、§2.3 準拠）
    - ハンドル: `<span id={handleId} className="block text-sm leading-[1.5] text-primary [overflow-wrap:anywhere]">@{item.handle}</span>`（`AssociationItem` と同様に `[overflow-wrap:anywhere]` で長ハンドル折り返し対応、旧 `var(--mantine-color-anchor)` を置換）
    - PDS: `<span className="block text-xs leading-[1.5] text-muted-foreground [overflow-wrap:anywhere]">PDS: {pdsHostname}</span>`（`AssociationItem` と同様に `[overflow-wrap:anywhere]` で長ホスト名折り返し対応、旧 `fz={11}`・ハードコード色を caption 12px へ統一）
- **管理メニュー（右端、`!hideMenu` 時のみ）**:
  - `AssociationItem` と完全統一した shadcn `DropdownMenu` + `Button variant="ghost" size="icon"`。
  - Trigger: `ref={menuButtonRef}`, `type="button"`, `data-auth-account-menu`, `aria-label={\`${t('manage_account')} @${item.handle}\`}`（複数行での識別性向上、`AssociationItem` と統一）, `aria-haspopup="menu"`, `aria-busy={isUpdating || undefined}`, `disabled={disabled || isUpdating}`。
  - アイコン: 通常 `IconDotsVertical`（`size={18}`, `strokeWidth={1.75}`）、更新中 `IconLoader2`（`size={18}`, `strokeWidth={1.75}`, `animate-spin motion-reduce:animate-none`）。
  - Content: `align="end" className="w-48"`、`DropdownMenuLabel` `{t('manage_account')}`、項目（`IconChevronUp` / `IconChevronDown` / `IconRefresh` 各 16px / 1.75、`disabled={isFirst}` / `disabled={isLast}`）、`DropdownMenuSeparator`、削除項目（`variant="destructive"`、`IconTrash` 16px / 1.75）。
- **削除確認ダイアログ**:
  - `useDisclosure(false)` を `useState(false)` に置換（§5.1）。
  - `AssociationItem` と完全統一した shadcn `Dialog`（`showCloseButton={false}`、`className="max-h-[calc(100dvh-2rem)] overflow-y-auto"`、`onInteractOutside={(e) => e.preventDefault()}`）。
  - `DialogHeader`: `DialogTitle` `{t('confirm_delete_title')}`、`DialogDescription className="[overflow-wrap:anywhere]"` `{t('confirm_delete_text', { handle: item.handle })}`。
  - フッターボタン群: `flex flex-col gap-2 pt-2 sm:flex-row sm:justify-end`
    - キャンセル: `Button ref={cancelButtonRef} type="button" variant="outline"` `{t('cancel')}`（旧 `variant="subtle"` を `outline` へ統一）
    - 削除確定: `Button type="button" variant="destructive" disabled={isUpdating} aria-busy={isUpdating || undefined}`（`isUpdating` 時は先頭に `IconLoader2` 16px スピナー表示）

#### 状態・a11y・i18n
- **focus（開閉・削除成功後の復帰定義）**:
  - 選択ボタン・メニューボタン・ダイアログボタンすべて共通 2px フォーカスリング。
  - ダイアログ開時: `onOpenAutoFocus` でキャンセルボタン（`cancelButtonRef.current`）へ初期フォーカス。
  - **削除キャンセル時・削除失敗時（対象行が DOM に残存）**: `onCloseAutoFocus` で `menuButtonRef.current?.isConnected` を確認し、元の行の管理メニューボタンへ復帰する。
  - **削除成功時（対象行が DOM から除去）**: 親 `AuthAccountList` 側で `AssociationListClient.tsx` の `focusAfterDelete(did, index)` と同一のリトライ付きフォーカス復帰を実行し、`<body>` へのフォーカス迷子を防ぐ。優先順位は以下の通り：
    1. **残存行がある場合**: 削除位置の **次の行**（末尾行削除時は **直前の行**：`rows[Math.min(index, rows.length - 1)]`）内の有効な管理メニューボタン（`[data-auth-account-menu]:not([disabled])`）。メニューボタンが無い（`hideMenu`）または無効な場合は、同行のアカウント選択ボタン（`[data-testid="auth-account-select"]:not([disabled])`）。
    2. **全件削除して空状態になった場合**: 空状態の `RegisterForm` 内ハンドル入力欄（`input[name="handle"]`）。
    3. **上記いずれも存在しない・フォーカス不可の場合**: `PassportBook` 内または `CancelReturnLink` の先頭フォーカス可能要素へフォールバックする。
- **disabled / loading**: `disabled || isUpdating` で選択ボタンを `disabled` にし、`!selected` 時のみ `opacity-60`（選択確定後の出発遷移中は選択行の不透明度を維持）。`isUpdating` 中はメニューボタンも `disabled` + `aria-busy="true"` + スピナー表示。
- **i18n**: 既存 `Auth` 名前空間キー（`manage_account`, `move_up`, `move_down`, `refresh_metadata`, `delete`, `confirm_delete_title`, `confirm_delete_text`, `cancel`）をすべて維持。新規キー追加なし。

---

### 3.2 `AuthAccountList`（`packages/frontend/src/components/AuthAccountList.tsx`）

`/authentication` の本体。通常表示（アカウント選択台帳）と出発表示（`PassportCard` + 経路アニメーション / Express Pass カウントダウン）の 2 状態を持つ。

#### レイアウト・構造（アカウント選択状態）
- **ルートコンテナ**: `<div className="flex flex-col gap-6">`（旧 `<Stack gap="lg">` を置換、`AssociationList.tsx` と統一）。
- **`PassportBook`**: `variant="refreshed"` を明示指定（`title={t('title')} destination={{ label: t('destination'), domain }}`）。
  - 紙面コンテナ: `<div className="relative z-10 bg-brand-paper dark:bg-card">`（`AssociationListClient` / `PassportPage variant="refreshed"` と統一）。
  - 注: 親ページ `authentication/page.tsx` の `lp-hero` / Mantine `Container` は Phase 4 で移行するが、共存中も `PassportBook variant="refreshed"` は崩れず収まる。
- **安全な法的リンク（`legalLinks` — 初回確認と通常表示で完全共有）**:
  - 既存 `safeHttpsUrl(termsOfServiceUrl)` / `safeHttpsUrl(privacyPolicyUrl)` による検証（`https:` プロトコル限定かつ `username`/`password` 付き URL 拒否）をそのまま維持し、有効な URL が 1 つ以上ある場合のみ共有ノード `legalLinks` を生成する。
  - コンテナ: `<div className="flex flex-wrap items-center gap-x-1 gap-y-0.5">`（旧 `styles.legalLinks` の負マージンを廃し、外側パディングで 4px グリッド整列させる）。
  - 各リンク（`safeTerms` → `t('terms_of_service')`、`safePrivacy` → `t('privacy_policy')`）: 旧 Mantine `<Anchor>` をネイティブ `<a href={...} target="_blank" rel="noopener noreferrer">` に置換。
    - クラス: `inline-flex min-h-9 items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-primary transition-colors duration-150 hover:bg-accent hover:underline underline-offset-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-brand-paper dark:focus-visible:ring-offset-card`
    - 外部リンクアイコン: `IconExternalLink` `size={14}` `strokeWidth={1.75}` `className="shrink-0 opacity-70"` `aria-hidden="true"`（`text-xs` 12px テキストとの視覚バランスを優先した 14px 適用。`ExpressLoginSetting` の `IconCheck size={14}` と同列の極小インライン例外）。
  - **描画位置（初回・通常・出発の 3 状態）**:
    1. **初回利用確認時（`confirmationRequired`）**: `<FirstUseNotice title={t('first_use_title')} notice={t('first_use_notice')} origin={firstUseOrigin} footer={legalLinks} />` — 上記と同一の安全な `legalLinks` を `FirstUseNotice` の `footer` prop へ渡し、確認パネル下部の区切り線下に描画する（§3.4）。
    2. **通常表示時（`!confirmationRequired && legalLinks`）**: 旧 `styles.legalBar`（クリーム地 `#fbf6ea` + 金 inset 枠）を廃止し、`<div className="mx-4 mt-4 rounded-lg border border-border bg-muted/40 px-2 py-1 sm:mx-5">{legalLinks}</div>` 内に同一の `legalLinks` を描画する。
    3. **出発表示時（`departureDate && activeSelectedItem`）**: 法的リンクは描画しない（既存仕様維持）。
- **警告バナー（`isLoopback || !effectiveVerified` 時）**:
  - 旧 Mantine `<Alert color="orange" radius={0} className={styles.warning}>` を shadcn `<Alert variant="warning">` へ置換（§1.2 で追加する `warning` variant を使用）。
  - 配置: `<div className="px-4 pt-4 sm:px-5">` 内に `<Alert variant="warning">`（角丸 `rounded-lg`、border・subtle 背景で紙面との境界を明快にする）。
  - アイコン: `IconAlertTriangle` `size={16}` `strokeWidth={1.75}` `aria-hidden="true"`（旧 18px → 16px 統一）。
  - `AlertTitle`: `{isLoopback ? t('loopback_warning_title') : t('unverified_domain_title')}`（`text-sm font-semibold`）。
  - `AlertDescription`: `<p className="text-xs leading-[1.65] text-warning-subtle-foreground">{...}</p>`。
- **空状態（`items.length === 0`）**:
  - `AssociationList.tsx` と統一: `<div className="flex flex-col gap-4 px-5 py-6 [overflow-wrap:anywhere]">` に `<p className="text-base font-semibold text-foreground">{t('no_accounts')}</p>` + `<RegisterForm handleCount={0} ledger />`。
- **アカウント一覧 + 追加フォーム（`items.length > 0`）**:
  - リスト部: `<div className="flex flex-col divide-y divide-border">` に `AuthAccountItem` を並べる（旧 `styles.rows` の破線区切りを `divide-border` の 1px 実線へ統一し、`AssociationListClient` と揃える。`key` は削除後の不要な再マウントを防ぐため `item.did` を基本とし、`onDelete` 完了後に §3.1 定義の `focusAfterDelete(item.did, index)` を実行して次の行／直前の行／空状態の `input[name="handle"]` へフォーカスを移す）。
  - 区切り線: `<div aria-hidden="true" className="mx-4 h-px bg-border" />`
  - 追加部: `<div className="px-4 py-3"><RegisterForm handleCount={items.length} ledger /></div>`
- **キャンセル復帰リンク（`cancelUrl` あり）**: `<CancelReturnLink href={cancelUrl} label={t('cancel_and_return')} />`（§3.5）。

#### レイアウト・構造（出発・Express Pass カウントダウン状態）
- **スクリーンリーダー用見出し・ライブリージョン**:
  - 旧 `<VisuallyHidden component="h1">` → `<h1 className="sr-only">{t('departure', { domain })}</h1>`
  - 旧 `<VisuallyHidden role="status">` → `<span role="status" className="sr-only">{t('authenticating_message', { domain, pds })}</span>`
- **`PassportCard` の `portrait`**:
  - 旧 Mantine `<Avatar src={...} className={visual.photo} radius="md" />` → shadcn `<Avatar className={cn(visual.photo, 'rounded-md')}>` + `<AvatarImage src={...} alt="" className="object-cover" />` + `<AvatarFallback className="rounded-md bg-muted text-lg font-semibold text-muted-foreground">{initial}</AvatarFallback>`。
- **手動選択へ戻るボタン（`choose_manually`）**:
  - 旧 Mantine `<Button variant="default" radius="xl" size="sm" className={styles.expressCancelButton}>` → shadcn `<Button ref={cancelButtonRef} type="button" variant="outline" size="sm" data-paused={effectivePaused || undefined} className="data-[paused=true]:border-primary data-[paused=true]:text-primary">`。
  - 旧 `radius="xl"`（ピル型）を廃止し `rounded-md` へ統一（§3.1）。
  - 先頭アイコン: `IconArrowLeft` `size={16}` `strokeWidth={1.75}` `aria-hidden="true"`（旧 15px → 16px）。
  - hover / focus によるカウントダウン一時停止（`onMouseEnter/Leave`, `onFocus/Blur`）と `cancelButtonRef` のイベント除外ロジックは完全維持。
- **出発経路アニメーション（`departureStub` / `route*`）**:
  - 既存 `AssociationList.module.css` の `.departureStub`〜`.routePlane` アニメーション構造・`data-waiting="true"`・`@media (prefers-reduced-motion: no-preference)` は維持しつつ、**Phase 2 での `--mantine-primary-color-filled` / `--passport-ink` 置換対象は `AuthAccountList` 出発演出スコープ（`.routeTrack::after` の `var(--primary)`、`.expressCancelButton[data-paused="true"]` の `var(--primary)`〔TSX の `data-[paused=true]:border-primary` 移行に伴い未使用なら削除〕、`.routeNode` の `var(--brand-ink)`、および `.departureStub` / `.routeTrack::before` の破線色 `var(--border)` ベース化）に限定する**。
  - **classic `PassportBook` 用 `.book` / `.cover` は Phase 4/5 の `classic` variant 撤去まで変更しない**（`add/page.tsx`・`share/[token]/page.tsx` が使用中であり、`.cover` は `color: white` 背景のため `var(--primary)` へ置換すると dark モード `#80abdd` 上で白文字コントラストが破綻する。将来もし先に固定紺トークンへ置換する必要がある場合は `var(--primary)` ではなく **`var(--brand-navy)`** を使う。§8 項目 3・4）。
- **通知**: `notifications.show` → `toast.error(t('boarding_error_title'), { description: t('boarding_failed') })`（§4.2）。

#### 状態・a11y・i18n
- **ロジック不変**: Express Pass カウントダウン、bfcache / `back_forward` 復帰キャンセル、`visibilitychange` / `blur` / 外部フォーカスによる一時停止、`startBoarding` / `startServerCompletion` の `verification_required` / `confirmation_required` 状態遷移は変更しない（独立ロジックレビュー対象）。
- **i18n**: `Auth` 名前空間キーはすべて維持。新規キー追加なし。

---

### 3.3 `AuthSuggestedAccountItem`（`packages/frontend/src/components/AuthSuggestedAccountItem.tsx`）— **D1 案A 確定により削除対象**

> [!IMPORTANT]
> コードベース探索の結果、本コンポーネントは **プロダクションコードからの参照が 0 件**（`AuthSuggestedAccountItem.test.tsx` のみ参照）であることを確認済みであり、**§7 D1 案A 確定** に基づき Phase 2 で移行せず **削除** する。

- **削除対象ファイル**:
  - `packages/frontend/src/components/AuthSuggestedAccountItem.tsx`
  - `packages/frontend/src/components/__tests__/AuthSuggestedAccountItem.test.tsx`
- **影響整理**:
  - 削除前にプロダクションコードからの import / 参照が 0 件であることを再確認する。
  - 本コンポーネント内に存在した `@mantine/notifications` 呼び出し 2 件（L44, L63）は削除により解消されるため、Phase 2-2 の通知置換対象は **3 ファイル 31 呼び出し**（§4.3）となる。

---

### 3.4 `FirstUseNotice`（`packages/frontend/src/components/FirstUseNotice.tsx`）

初回利用アプリへの認証確認パネル。`AuthAccountList`（`embedded={false}`）と `AddHandleClient`（`embedded={true}`）の 2 箇所で使用される。

#### デザイン刷新方針（`design-system.md` §1.2・§9 との整合）
- 旧 `AssociationList.module.css` の `.firstUse*` は、アドホック金線 `#b58a32`（AA 未達のため廃止対象）、クリーム地 `#fbf6ea`、放射状金グロー、紺グラデ角丸アイコンタイルを含んでいた。
- 本仕様では Mantine `Text` と `AssociationList.module.css` 依存を撤去し、`PassportBook` / `PassportPage` の紙面上で落ち着いて信頼感を伝える **primary tint 情報パネル + 枠付きモノスペース origin ボックス** に刷新する（**§7 D3 案A 確定済み**）。

#### レイアウト・構造
- **ルート `<section>`**:
  - 属性維持: `aria-labelledby="first-use-title"`, `data-testid="first-use-notice"`。
  - 外側余白（`embedded` prop による切替）:
    - `embedded={false}`（既定、`PassportBook` 内）: `mx-4 mt-4 sm:mx-5`
    - `embedded={true}`（`AddHandleClient` の縦積み内）: `m-0`
  - パネル面: `rounded-xl border border-primary/20 bg-primary/5 p-4 text-foreground [overflow-wrap:anywhere]`（`shadow-none`）。
- **ヘッダー＆説明（`flex items-start gap-3`）**:
  - アイコン: Tabler `IconShieldLock` `size={18}` `strokeWidth={1.75}` `className="mt-0.5 shrink-0 text-primary"` `aria-hidden="true"`（旧 42×42 グラデタイルを廃止）。
  - コンテンツ（`min-w-0 flex-1`）:
    - 見出し: `<h2 id="first-use-title" className="text-base leading-[1.4] font-semibold text-foreground">{title}</h2>`
      - **H2 規約の明示的例外**: `feat/design-system.md` §2.1〜§2.3 はセクション見出し H2 に `font-heading text-2xl font-bold`（Zen Maru Gothic 24px）を規定しているが、`FirstUseNotice` は `PassportBook` / `PassportPage` の `<h1>` 直下に置かれるコンパクトな通知パネルであり、文書アウトラインおよび `aria-labelledby="first-use-title"` のため意味論上 `<h2>` を維持する必要がある一方、視覚的にはカード内コンパクト見出し（Geist 16px `font-semibold`）が適切である。本箇所は H2 規約の意図的な例外として確定し、`feat/design-system.md` 側の改訂方針を §8 項目 7 に記録する。
    - 本文: `<p className="mt-1 text-xs leading-[1.65] text-muted-foreground">{notice}</p>`（`bg-primary/5` パネル上で light 約 5.34:1 / dark 約 6.43:1 で AA 4.5:1 以上を確保）。
- **確認対象オリジン枠（`mt-3`）**:
  - コンテナ: `<div className="flex items-start gap-2 rounded-md border border-border bg-background px-3 py-2">`（旧左金線バーを枠付きボックスへ置換し、正確なスキーム＋ホスト＋ポートを識別しやすくする）。
  - アイコン: Tabler `IconWorld` `size={16}` `strokeWidth={1.75}` `className="mt-0.5 shrink-0 text-muted-foreground"` `aria-hidden="true"`（旧 `lucide-react` `Globe` 14px を Tabler 16px へ統一）。
  - オリジン文字列: `<bdi dir="ltr" className="min-w-0 flex-1 font-mono text-sm leading-[1.45] font-semibold text-foreground [overflow-wrap:anywhere]">{origin}</bdi>`（`tracking-tight` 不使用、折り返し対応）。
- **フッタースロット（`footer` 指定時のみ）**:
  - `<div className="mt-3 border-t border-border pt-2">{footer}</div>`
  - `AuthAccountList` では初回利用確認時（`confirmationRequired`）に、通常表示の法的リンクバーと同一の安全な `legalLinks`（`safeHttpsUrl` 検証済みの利用規約・プライバシーポリシーリンク群、§3.2）を `footer` へ渡して描画する。

#### 状態・a11y・i18n
- 静的ランドマーク `<section aria-labelledby="first-use-title">` と `<bdi dir="ltr">` による双方向テキスト隔離を維持。
- テキストはすべて props 経由で受け取るため i18n 影響なし。

---

### 3.5 `CancelReturnLink`（`packages/frontend/src/components/CancelReturnLink.tsx`）

エラーコールバックをオプトインしたアプリへ戻る低強調リンク。`AuthAccountList` と `AddHandleClient` で使用される。

#### レイアウト・構造
- **ラッパー**: `<div className="flex justify-center">`（旧 Mantine `<Group justify="center">` を置換）。
- **リンク `<a>`**（ハイドレーション前動作のため実 `<a>` と `href={href}` を維持）:
  - 属性: `href={href}`, `onClick={onClick}`, `aria-disabled={disabled || undefined}`（`aria-disabled="true"` の意味論に従い、フォーカス可能にして無効状態を支援技術へ伝えつつ、`onClick` でポインタ・Enter 双方の遷移を確実に抑止する）。
  - クラス:
    ```
    cn(
      'inline-flex min-h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground hover:underline underline-offset-4 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
      disabled && 'pointer-events-none opacity-50'
    )
    ```
  - タップ領域: `min-h-9`（36px）と `px-3` でモバイルでも押しやすい領域を確保。
  - アイコン: `<IconArrowLeft size={16} strokeWidth={1.75} aria-hidden="true" />`（旧 `size={14}` を §3.3 標準の 16px へ統一）。

#### 状態・a11y・i18n
- **focus**: 共通 2px フォーカスリング（`rounded-md`）。
- **disabled**: `aria-disabled="true"` + `pointer-events-none opacity-50` + `onClick` ガード（`event.preventDefault(); if (!disabled) window.location.replace(href);`）で、無効状態の伝達と誤遷移防止を両立する。
- **i18n**: `label` prop 経由のため変更なし。

---

### 3.6 `CustomBadge`（`packages/frontend/src/components/CustomBadge.tsx`）

#### 移行方針（2段階戦略・**§7 D2 案A 確定済み**）
`CustomBadge` は Phase 4 対象の 3 ファイル（`DirectoryClient.tsx`, `DomainList.tsx`, `ExampleAppClient.tsx`）の計 8 箇所から呼ばれている。
- **Phase 2（本仕様の対象）**: `CustomBadge.tsx` 内部から `@mantine/core`（`Box`, `BoxProps`, `rem`）と `--mantine-*` 参照を全廃し、`components/ui/badge.tsx`（`Badge`）へ委譲する **Mantine 非依存アダプタ** へ書き換える（**D2 案A 確定済み**）。
- **Phase 4〜5**: 各ページ移行時に呼び出し元を直接 `<Badge variant="...">` へ置き換え（`ExampleAppClient` のコールバック受信バッジは Phase 4 で直接 `<Badge variant="info">` へ置換）、参照 0 件になった時点で `CustomBadge.tsx` を削除する。

#### Props・スタイル仕様
- Props: `children: React.ReactNode`, `color?: string`（既定 `'blue'`）, `variant?: 'light' | 'filled' | 'dot'`（既定 `'light'`）, `className?: string`, `style?: React.CSSProperties`, および `React.ComponentProps<'span'>`（`BoxProps` を廃止）。
- 形状の刷新（`design-system.md` §4 準拠）: 旧 `borderRadius: 100`（ピル）および `fontWeight: 700` を廃止し、`Badge` 標準の `rounded-md px-2 py-0.5 text-xs font-medium`（高さ 20–24px 目安）に統一する。
- **既存呼び出し元 8 箇所の variant / color マッピング**（`feat/design-system.md` §1.3「カテゴリチップは `secondary` / `outline`、選択状態は `bg-primary/10 text-primary` の単色系に統一」と整合。実装で確定した border / 文字コントラスト調整を含む）:

| `variant` | `color` | 主な呼び出し元 | 移行先 `Badge` / クラス | ドット表示（`dot` 時） |
| --- | --- | --- | --- | --- |
| `light`（既定） | `blue` | `DirectoryClient`（**未選択**・展開時カテゴリ）、`ExampleAppClient`（コールバック受信） | **`variant="secondary"` + `border-foreground/15 bg-secondary text-foreground/80`** へ一本化（`DirectoryClient` の未選択カテゴリを neutral の `secondary` へ統一。※`ExampleAppClient` のみ Phase 4 の直接 `Badge` 置換時に `variant="info"` へ昇格） | — |
| `light` | `teal` | `DomainList`（OAuth ポリシー準備完了、搭乗設定済み） | `variant="success"`（`border-success-border bg-success-subtle text-success-subtle-foreground`） | — |
| `light` | `orange` | `DomainList`（OAuth ポリシー未設定） | `variant="warning"`（`border-warning-border bg-warning-subtle text-warning-subtle-foreground`） | — |
| `light` | `gray` | `DomainList`（搭乗未設定） | `variant="secondary"` + `border-foreground/15 bg-secondary text-foreground/80` | — |
| `light` | `red` | （予備） | `variant="outline"` + `border-destructive-border bg-destructive-subtle text-destructive-subtle-foreground`（§1.2 AA 配色準拠） | — |
| `filled` | `blue` / `gray` | `DirectoryClient`（**選択中**カテゴリ / **選択中**タグ — コードベース内で `filled` の唯一の呼び出し元） | **`variant="info"` + ディレクトリ選択用上書き `border-primary/40 bg-primary/10 text-primary`** — `design-system.md` §1.3 に従い選択状態を primary tint へ統一（旧濃いベタ塗り `bg-primary` は不使用）。§1.2 の `info` 基本定義 `border-primary/20 bg-primary/10 text-primary` は維持し、選択中チップは未選択チップより明確に識別するため枠線を `border-primary/40` へ強める | — |
| `filled` | `teal` / `orange` / `red` | （予備） | `bg-success text-success-foreground` / `bg-warning text-warning-foreground` / `variant="destructive"` | — |
| `dot` | `teal` | `DomainList`（公開中） | `variant="outline"` + `gap-1.5 border-foreground/15 bg-transparent text-foreground/80` | `<span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-success" />` |
| `dot` | `gray` | `DirectoryClient`（**未選択**・展開時タグ）、`DomainList`（非公開） | `variant="outline"` + `gap-1.5 border-foreground/15 bg-transparent text-foreground/80`（未選択タグを `outline` + muted dot へ統一） | `<span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-muted-foreground" />` |
| `dot` | `blue` / `orange` / `red` | （予備） | `variant="outline"` + `gap-1.5 border-foreground/15 bg-transparent text-foreground/80` | `bg-primary` / `bg-warning` / `bg-destructive` |

- `dot` は全色共通で `border-foreground/15 bg-transparent text-foreground/80` を適用する（ドット色のみ `color` に応じて `bg-success` / `bg-muted-foreground` / `bg-primary` / `bg-warning` / `bg-destructive` を切り替える）。
- **視覚差の確認（ディレクトリ）**: 未選択カテゴリ（`variant="secondary"` + `border-foreground/15 bg-secondary text-foreground/80`）・未選択タグ（`variant="outline"` + `border-foreground/15 bg-transparent text-foreground/80` + muted dot）と、選択中カテゴリ／タグ（`variant="info"` + ディレクトリ選択用上書き `border-primary/40 bg-primary/10 text-primary`）が明確に識別でき、`feat/design-system.md` §1.3 の単色系規約と Phase 2 時点から一貫する。§1.2 の `info` 基本定義（`border-primary/20 bg-primary/10 text-primary`、AA: light 9.72:1 / dark 6.29–7.37:1）は維持する。

- **a11y**: 装飾ドットには必ず `aria-hidden="true"` を付与し、テキスト意味だけで状態が伝わる構造を維持する。`DirectoryClient` のように `<button aria-pressed={...}>` 内に配置される場合、フォーカスリングは親 `<button>` 側で制御する（`Badge` 自体は非インタラクティブ `<span>`）。

---

## 4. 通知（`@mantine/notifications` → Sonner 直接置換）デザイン仕様

`feat/ui-migration/spec.md` §1 の決定に従い互換ラッパーは作らず、`sonner` の `toast` API へ直接置換する。

### 4.1 `<Toaster>` 基盤仕様（`packages/frontend/src/components/ui/sonner.tsx` + `globals.css` + `app/[locale]/layout.tsx`）

| 項目 | 確定仕様 | 理由・根拠 |
| --- | --- | --- |
| `theme` | `(resolvedTheme ?? theme) as ToasterProps['theme']` | `ThemeProvider` の解決済みテーマと確実に同期 |
| `position` | `"top-right"`（**§7 D4 案A 確定済み**） | 旧 Mantine `<Notifications position="top-right" />` と一致。モバイル下部の主 CTA や `CancelReturnLink` と重ならない |
| `closeButton` | `true`（**§7 D4 案A 確定済み**。loading トーストのみ `closeButton: false` かつ `dismissible: false`） | 旧 Mantine の `withCloseButton: true` 既定と同等。後述のとおり Sonner の Escape はスタック折り畳みのみであるため、キーボードからの個別解除手段として必須 |
| `richColors` | `false`（不使用） | Sonner 既定パレットではなく AtPassport の WCAG AA 検証済みセマンティックトークンを適用するため |
| **本番 CSP 対応（同梱 CSS の静的 import）** | **課題**: `sonner@2.0.8`（`dist/index.mjs`）はモジュール読み込み時に `__insertCSS()` で **`nonce` 属性のない `<style>` 要素** を `<head>` へ動的挿入する。開発環境（`src/lib/csp.ts`: `style-src 'self' 'unsafe-inline'`）では適用されるが、**本番 CSP（`style-src 'self' 'nonce-${nonce}'`）下では動的 `<style>` が拒否され、Sonner の固定配置・スタック展開／折り畳み・閉じるボタン配置・モバイル幅等の基盤 CSS が一切適用されない**。<br>**確定方式**: **`app/[locale]/layout.tsx` で `import './globals.css'` より前に `import 'sonner/dist/styles.css'` を静的 import** し、Next.js がビルドする `'self'` スタイルシートとして配信する（`sonner/package.json` の `exports["./dist/styles.css"]` を利用）。<br>※注1: 静的 import により本番 CSP 下での描画・レイアウト適用は担保されるが、`__insertCSS()` 自体はクライアント読み込み時に毎回実行されるため、ブロック時の CSP 違反エラー（コンソール出力・CSP レポート）は **§8-6 の残課題** として追跡する。<br>※注2: Sonner が `<ol>` / `<li>` へ設定するインライン `style` 属性（`--offset`, `--width` 等）は `style-src-attr 'unsafe-inline'` により許可されるため、Phase 5 の `csp.ts` 見直し時にも Sonner 利用を前提に確認する | 本番 CSP 下で Sonner 基盤スタイルが欠落する障害を防ぎつつ、カスケード順で `globals.css` の上書きルールを後置するため |
| **unlayered CSS の確実な上書き方式（完全セレクタ・詳細度規定）** | **課題**: 静的 import した `sonner/dist/styles.css`（および開発環境で `globals.css` より後置される `__insertCSS()` の動的 `<style>`）はいずれも `@layer` を持たない unlayered CSS であり、Tailwind v4 の `@layer utilities`（`toastOptions.classNames`）に常に優先される。さらに `.toaster[data-sonner-toaster] [data-title]` のような簡略セレクタ（詳細度 `(0,3,0)`）では Sonner 既定 `[data-sonner-toast][data-styled='true'] [data-title]`（`(0,3,0)`）と同点になり、開発環境で後置される動的 `<style>` に負ける。また Sonner 既定には dark 用 `[data-sonner-toaster][data-sonner-theme='dark'] [data-sonner-toast] [data-close-button]`（`(0,4,0)`）、`[data-sonner-toast][data-styled='true']:hover [data-close-button]:hover`（`(0,5,0)`）、dark `:hover`（`(0,5,0)`）、`[data-sonner-toast][data-styled='true'] [data-close-button]:focus-visible`（`(0,4,0)`）が存在する。加えて Tailwind v4 の `@theme inline` は `--radius-lg` / `--font-sans` を実行時 CSS 変数として出力しないため、生 CSS・インライン `style` では実在変数 `--radius` / `--font-geist-sans` を直接参照する必要がある。<br>**確定方式**: Sonner 標準のレイアウト・スタック・RTL 配置（`data-styled="true"`）を活かしつつ、(1) `<Sonner className="toaster group">` へ CSS 変数（`--normal-bg: var(--popover)`, `--normal-text: var(--popover-foreground)`, `--normal-border: var(--border)`, `--border-radius: var(--radius)`）をインライン `style` で渡し、(2) **`globals.css` に `[data-sonner-toast][data-styled='true']` を含む高詳細度 unlayered 完全セレクタ群（下表・CSS 仕様）**を定義し、開発環境（動的 `<style>` 後置）および本番 CSP 下（静的 `sonner/dist/styles.css` のみ適用）の双方で全プロパティが Sonner 既定 CSS より厳密に高い詳細度で勝つことを保証する（※`toastOptions.classNames` を併用する場合も `@layer utilities` 単体では負けるため、`globals.css` の unlayered ルールを唯一の正とする） | `design-system.md` §4・§5 の浮遊要素表現と共通フォーカスリングを、本番 CSP 下・開発環境下（動的 `<style>` 後置）および Tailwind v4 カスケードレイヤー・`@theme inline` 仕様下で詳細度負け・未定義変数なく確実に反映させるため |
| **英語既定ラベルと既存訳の扱い** | • **閉じるボタン（`toastOptions.closeButtonAriaLabel`、Sonner 既定 `"Close toast"`）**: 既存 `messages/*.json` の全 6 言語に定義済みの **`Directory.filter_close`**（`en: "Close"`, `ja: "閉じる"`, `de: "Schließen"`, `es: "Cerrar"`, `fr: "Fermer"`, `pt: "Fechar"`）を再利用する。**型契約（`sonner@2.0.8` 整合）**: `closeButtonAriaLabel` は `sonner@2.0.8` の `ToasterProps` に存在せず `ToastOptions` のみの定義であるため、`sonner.tsx` のラッパー型を **`ToasterProps & { closeButtonAriaLabel?: string }`** へ拡張し、分割代入で `{ closeButtonAriaLabel, toastOptions, ...props }` として `closeButtonAriaLabel` を `...props` から分離（`<Sonner>` トップレベルへ渡さない）したうえで、`toastOptions={{ ...toastOptions, closeButtonAriaLabel: closeButtonAriaLabel ?? toastOptions?.closeButtonAriaLabel ?? 'Close' }}` へ橋渡しする。`app/[locale]/layout.tsx`（`getTranslations('Directory')`）から `<Toaster closeButtonAriaLabel={tDir('filter_close')} />` として注入する（`sonner.tsx` 単体を `next-intl` 非依存に保ち、テスト独立性も維持）。<br>• **通知コンテナ（`containerAriaLabel`、Sonner 既定 `"Notifications"` → `aria-label="Notifications alt+T"`）**: 既存 `messages/*.json` 6 言語に「通知」相当のキーが存在しないため、Phase 2 の新規 i18n キー非追加ルールに従い既定値を維持する（不自然な別キー流用は行わない）。完全多言語化は §8 の後続 i18n 課題として記録する | 新規 i18n キー追加禁止ルールと `sonner@2.0.8` の型定義を守りつつ、既存 6 言語訳で閉じるボタンの英語露出を解消し、残余の英語既定ラベル（`containerAriaLabel`）の扱いも明確化するため |
| **キーボード操作・フォーカス遷移・タイマー停止仕様** | • **`Alt+T`（既定 `hotkey: ['altKey', 'KeyT']`）→ `Tab` 遷移**: `Alt+T` でスタックを展開（`setExpanded(true)`）し通知リスト（`<ol tabIndex={-1}>`）へフォーカス移動する。以後の `Tab` で各トースト（`<li tabIndex={0}>`）→ 各トースト内の閉じるボタン（`<button data-close-button>`）の順に巡回し、リスト外へ抜けると `<ol>` の `onBlur` で直前のフォーカス元へ復帰する。<br>• **`Escape` の実挙動と不可視フォーカス対策**: Sonner の実仕様上、`Escape` は通知領域内フォーカス時に **展開されたスタックを折り畳む（`setExpanded(false)`）のみ** であり、個別トーストの削除（dismiss）も行わずフォーカスも移動しない。さらに Sonner 既定 CSS は折り畳み時の非先頭トースト（`[data-expanded='false'][data-front='false']`）の子要素を `opacity: 0` のみで隠すため、**既定のままでは `Escape` 後（または未展開時の `Tab` 巡回時）に非先頭トーストの閉じるボタンが不可視のままフォーカスされ得る問題**がある。Phase 2 では (1) 上記 `globals.css` ルールで折り畳み中非先頭トースト子要素に `visibility: hidden; pointer-events: none;` を設定して Tab による不可視ボタンへの到達を遮断し、(2) `sonner.tsx` で `<Sonner>` の `<section>` 参照に対する `Escape` 押下時、フォーカスが非先頭トースト（`[data-sonner-toast][data-front='false']`）配下にあれば可視の先頭トースト（`[data-sonner-toast][data-front='true']`）へフォーカスを退避させる（イベントはそのまま `document` へ伝播し Sonner の `setExpanded(false)` を正常実行）。<br>• **個別解除**: キーボードでトーストを閉じる操作は、`Alt+T`（展開）後に `Tab` で対象トースト内の **閉じるボタン**（`[data-close-button]`、ネイティブ `<button>`）へ移動し Enter / Space で実行する（`loading` トースト中は `closeButton: false, dismissible: false` で誤解除を防止）。<br>• **自動消去タイマー停止条件（`sonner@2.0.8` 実装整合）**: 自動消去タイマーが一時停止するのは **`expanded`（ポインタ hover または `Alt+T` 展開中）・`interacting`（解除可能トーストへのポインタ押下中）・`isDocumentHidden`（タブ非表示中）のいずれかが真のときのみ** である（`loading` と `duration: Infinity` は自動消去しない）。**フォーカス単独（`Tab` 移動やトースト・閉じるボタンへのフォーカス）ではタイマーは停止しない**（`<ol>` の `onFocus` は復帰先要素の記録のみ）。また `Escape`・ポインタ離脱・ドラッグ終了・残数 1 件以下への更新で `expanded` が `false` へ戻るとタイマーは再開するため、エラー通知は十分な読了時間として `duration: 5000` を標準とする | `sonner@2.0.8` の実挙動（`Escape`・フォーカス遷移・タイマー停止条件）と仕様・テスト・実ブラウザ検証を完全に整合させ、不可視フォーカス問題（WCAG 2.4.7）を防ぐため |
| `icons` | Tabler 16px / `strokeWidth={1.75}` / `aria-hidden="true"`：<br>`success`: `IconCircleCheck`<br>`info`: `IconInfoCircle`<br>`warning`: `IconAlertTriangle`<br>`error`: `IconAlertCircle`<br>`loading`: `IconLoader2`（`animate-spin motion-reduce:animate-none`） | アプリ内アイコン言語の統一（§3.3） |

#### `globals.css` に定義する Sonner 上書きルール（完全セレクタと詳細度比較）

以下の全ルールを `app/[locale]/globals.css` に **unlayered** で定義する。すべてのセレクタに `[data-sonner-toast][data-styled='true']` を含め、dark 用は `[data-sonner-theme='dark']` を含む `(0,6,0)`〜`(0,7,0)`（`(0,5,0)` 以上）、閉じるボタンの `:hover` / `:focus-visible` も Sonner 既定（`sonner/dist/styles.css`）より厳密に高い詳細度とする。

| 対象 | Sonner 既定の最大詳細度（`sonner/dist/styles.css`） | 確定上書き完全セレクタ（詳細度） |
| --- | --- | --- |
| トースト本体 | `[data-sonner-toast][data-styled='true']` `(0,2,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true']` **`(0,4,0)`** |
| セマンティック枠（`error` / `success` / `warning` / `info`） | `[data-sonner-toast][data-styled='true']` `(0,2,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='...']` **`(0,5,0)`** |
| セマンティックアイコン | `[data-sonner-toast][data-styled='true'] [data-icon]` `(0,3,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='...'] [data-icon]` **`(0,6,0)`** |
| タイトル | `[data-sonner-toast][data-styled='true'] [data-title]` `(0,3,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-title]` **`(0,5,0)`** |
| 本文（light / dark） | light `(0,3,0)` / dark `[data-sonner-toaster][data-sonner-theme='dark'] [data-description]` `(0,3,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-description]` **`(0,5,0)`**、`.toaster[data-sonner-toaster][data-sonner-theme='dark'] [data-sonner-toast][data-styled='true'] [data-description]` **`(0,6,0)`** |
| 閉じるボタン（通常・light / dark） | light `(0,3,0)` / dark `[data-sonner-toaster][data-sonner-theme='dark'] [data-sonner-toast] [data-close-button]` `(0,4,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-close-button]` **`(0,5,0)`**、`.toaster[data-sonner-toaster][data-sonner-theme='dark'] [data-sonner-toast][data-styled='true'] [data-close-button]` **`(0,6,0)`** |
| 閉じるボタン `:hover`（light / dark） | light `[data-sonner-toast][data-styled='true']:hover [data-close-button]:hover` `(0,5,0)` / dark `[data-sonner-toaster][data-sonner-theme='dark'] [data-sonner-toast] [data-close-button]:hover` `(0,5,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-close-button]:hover` **`(0,6,0)`**、`.toaster[data-sonner-toaster][data-sonner-theme='dark'] [data-sonner-toast][data-styled='true'] [data-close-button]:hover` **`(0,7,0)`** |
| トースト `:focus-visible` | `[data-sonner-toast]:focus-visible` `(0,2,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true']:focus-visible` **`(0,5,0)`** |
| 閉じるボタン `:focus-visible` | `[data-sonner-toast][data-styled='true'] [data-close-button]:focus-visible` `(0,4,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-close-button]:focus-visible` **`(0,6,0)`** |
| 折り畳み非先頭トースト子要素 | `[data-sonner-toast][data-expanded='false'][data-front='false'][data-styled='true'] > *` `(0,4,0)` | `.toaster[data-sonner-toaster] [data-sonner-toast][data-expanded='false'][data-front='false'][data-styled='true'] > *` **`(0,6,0)`** |

```css
/* Sonner unlayered overrides (globals.css)
 * @theme inline は --radius-lg / --font-sans を実行時 CSS 変数として出力しないため、
 * 実在変数 --radius / --font-geist-sans を直接参照する。
 */
.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] {
  border-radius: var(--radius);
  box-shadow: 0 4px 6px -1px rgb(0 0 0 / 0.1), 0 2px 4px -2px rgb(0 0 0 / 0.1);
  font-family: var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif;
  font-size: 0.875rem;
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='error'] {
  border-color: color-mix(in srgb, var(--destructive) 40%, transparent);
}
.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='error'] [data-icon] {
  color: var(--destructive);
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='success'] {
  border-color: var(--success-border);
}
.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='success'] [data-icon] {
  color: var(--success);
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='warning'] {
  border-color: var(--warning-border);
}
.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='warning'] [data-icon] {
  color: var(--warning);
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='info'] {
  border-color: color-mix(in srgb, var(--primary) 30%, transparent);
}
.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'][data-type='info'] [data-icon] {
  color: var(--primary);
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-title] {
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.4;
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-description],
.toaster[data-sonner-toaster][data-sonner-theme='dark'] [data-sonner-toast][data-styled='true'] [data-description] {
  font-size: 0.75rem;
  line-height: 1.5;
  color: var(--muted-foreground);
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-close-button],
.toaster[data-sonner-toaster][data-sonner-theme='dark'] [data-sonner-toast][data-styled='true'] [data-close-button] {
  background: var(--popover);
  border-color: var(--border);
  color: var(--popover-foreground);
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-close-button]:hover,
.toaster[data-sonner-toaster][data-sonner-theme='dark'] [data-sonner-toast][data-styled='true'] [data-close-button]:hover {
  background: var(--accent);
  border-color: var(--border);
  color: var(--accent-foreground);
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true']:focus-visible,
.toaster[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-close-button]:focus-visible {
  outline: 2px solid var(--ring);
  outline-offset: 2px;
  box-shadow: none;
}

.toaster[data-sonner-toaster] [data-sonner-toast][data-expanded='false'][data-front='false'][data-styled='true'] > * {
  visibility: hidden;
  pointer-events: none;
}
```

### 4.2 呼び出しパターン標準（4 パターン）

1. **単純通知（メッセージのみ）** — 既移行 `useHandleActions` / `ExpressLoginSetting` と同一
   - エラー: `toast.error(message)`（`duration` 既定 4000ms、長文や重要エラーは `duration: 5000` 可）
   - 成功: `toast.success(message)`
2. **タイトル + 本文通知**
   - エラー: `toast.error(title, { description: message, duration: 5000 })`
   - 成功: `toast.success(title, { description: message })`
3. **非同期処理（loading → success / error 遷移）**
   - 開始: `const id = toast.loading(titleOrMessage, { duration: Infinity, dismissible: false, closeButton: false });`（固定 ID を使う場合は `id` を明示指定）
   - 成功更新: `toast.success(title, { id, description: message, duration: 4000, dismissible: true, closeButton: true })`
   - 失敗更新: `toast.error(title, { id, description: message, duration: 5000, dismissible: true, closeButton: true })`
4. **遷移直前の永続ローディング（リダイレクト待ち）**
   - `toast.loading(message, { duration: Infinity, dismissible: false, closeButton: false })`

### 4.3 残存通知の置換対応表（3 ファイル 31 呼び出し・D1 案A 確定）

> [!NOTE]
> **D1 案A 確定** により `AuthSuggestedAccountItem.tsx`（旧 2 呼び出し：L44, L63）およびそのテストは削除対象となったため、Phase 2-2 の通知置換対象は **`AuthAccountList.tsx` (1) + `AddHandleClient.tsx` (3) + `DeveloperPortal.tsx` (27) = 計 3 ファイル 31 呼び出し** である。なお、`app/[locale]/layout.tsx` の `<Notifications />` / `@mantine/notifications/styles.css` および `packages/frontend/package.json` からの `@mantine/notifications` 撤去は Phase 5 で実施する（§5・§9）。

| ファイル | 対象箇所（1-based 行番号） | 旧 `@mantine/notifications` | 新 `sonner` 置換 |
| --- | --- | --- | --- |
| `AuthAccountList.tsx` | L267（1件） | `show({ title: boarding_error_title, message: boarding_failed, color: 'red' })` | `toast.error(t('boarding_error_title'), { description: t('boarding_failed'), duration: 5000 })` |
| `AddHandleClient.tsx` | L118, L126, L150（3件） | L118 loading / L126 green / L150 red | L118 `toast.loading(tAuth('departure', { domain: callbackHost }), { duration: Infinity, dismissible: false, closeButton: false })`<br>L126 `toast.success(t('success', { handle }))`<br>L150 `toast.error(msg)` |
| `DeveloperPortal.tsx`（計 27件） | 即時エラー 7件（L159, 168, 181, 205, 287, 716, 767） | `show({ title: error_title, message, color: 'red' })` | `toast.error(t('error_title'), { description: message, duration: 5000 })` |
| `DeveloperPortal.tsx` | `handleVerifyOAuth` 6件（L371 loading + L375, 380, 399, 406, 454 update） | `const id = show({ title: processing, loading: true, autoClose: false, withCloseButton: false })` → `update({ id, color: 'green' \| 'red', ... })` | `const id = toast.loading(t('processing'), { duration: Infinity, dismissible: false, closeButton: false })` → `toast.success`（`duration: 4000`）または `toast.error`（`duration: 5000`）に `{ id, description, dismissible: true, closeButton: true }` |
| `DeveloperPortal.tsx` | `handleVerifyFile`（file/DNS）6件（L463 loading + L467, 474, 486, 493, 536 update） | `const id = show({ title: processing, loading: true, autoClose: false, withCloseButton: false })` → `update({ id, color: 'green' \| 'red', ... })` | `const id = toast.loading(t('processing'), { duration: Infinity, dismissible: false, closeButton: false })` → `toast.success`（`duration: 4000`）または `toast.error`（`duration: 5000`）に `{ id, description, dismissible: true, closeButton: true }` |
| `DeveloperPortal.tsx` | `handleWithdraw` 4件（L545 loading + L553, 558, 591 update） | 開始 loading → 成功 `title: success_title, message: withdraw_success, color: 'blue'` / 失敗 `red`（2分岐） | 開始 `toast.loading` → 成功 `toast.success`（**§7 D5 案A 確定済み**・タイトル `success_title` と意味一致） / 失敗 `toast.error` |
| `DeveloperPortal.tsx` | `handleUpdateSettings` 4件（L603 loading + L642, 648, 691 update） | `const id = show({ title: processing, loading: true, autoClose: false, withCloseButton: false })` → `update({ id, color: 'green' \| 'red', ... })` | `const id = toast.loading(t('processing'), { duration: Infinity, dismissible: false, closeButton: false })` → `toast.success`（`duration: 4000`）または `toast.error`（`duration: 5000`）に `{ id, description, dismissible: true, closeButton: true }` |

- **a11y・キーボード操作**:
  - Sonner のライブリージョン（`aria-live` / `role="status"`）により支援技術へ通知される。
  - エラーは読了時間を確保するため `duration: 5000` を標準とする（`sonner@2.0.8` 実装では **フォーカス単独では自動消去タイマーが停止せず**、hover・`Alt+T` 展開中・ポインタ操作中・タブ非表示中のみ停止するため）。320–375px 幅での折り返し・200% 拡大時の見切れなし・本番 CSP 下および開発環境下での静的 `sonner/dist/styles.css` 読み込みと unlayered CSS 上書きの computed style を実ブラウザで確認する。
  - キーボード操作は §4.1 のとおり **`Alt+T` で通知リスト展開・`<ol>` フォーカス → `Tab` でトースト／閉じるボタン（既存 6 言語訳 `Directory.filter_close` による `aria-label`）へ移動し Enter / Space で個別解除** とし、**`Escape` は展開スタックの折り畳みのみ（個別削除しない）＋非先頭トースト配下からのフォーカス退避＋折り畳み中非先頭トースト子要素の `visibility: hidden` による不可視フォーカス防止** として仕様・検証を統一する。
  - モーダル（`Dialog`）表示中の背景トーストは支援技術から到達しづらいため、モーダル内操作のエラー通知は極力ダイアログを閉じた後またはインラインで提示する。
- **共存注記**: `AddHandleClient.tsx` / `DeveloperPortal.tsx` の Phase 2-2 通知置換では Mantine UI には触れず、通知呼び出しとテストのみ最小差分で差し替える（独立ロジックレビュー対象）。

---

## 5. hooks の置換方針と UI 表現規約

| hook | 現状 | 移行方針 | UI 表現・状態遷移規約 |
| --- | --- | --- | --- |
| `useDisclosure`（`@mantine/hooks`） | 残存は `AuthAccountItem.tsx` L53 の 1 箇所のみ（`AssociationItem` / `ShareSection` / `Header` は既に `useState(false)` へ置換済み） | `useState(false)` へ直接置換し、ラッパー hook は新設しない（**§7 D7 案A 確定済み**）。**Phase 2 ではアプリコードからの `@mantine/hooks` 直接利用をゼロにする**（`package.json` からのパッケージ撤去は Phase 5 で実施） | 削除確認など破壊的 Dialog は `onInteractOutside={(e) => e.preventDefault()}`、開時にキャンセルボタンへ初期フォーカス、閉時にトリガーボタンへフォーカス復帰（DOM 接続確認付き） |
| `useDebouncedCallback`（`src/hooks/useDebouncedCallback.ts`） | 実装・テスト・`RegisterForm` 統合済み（完了） | 維持 | デバウンス中も入力欄は `disabled` にしない。選択・blur・Escape・submit・unmount 時に `.cancel()` を呼び、古い候補ポップオーバーの遅延表示を防ぐ。ARIA combobox（`role="combobox"` / `listbox` / `option` / `aria-activedescendant`）を維持 |
| `useHandleActions`（`src/components/useHandleActions.ts`） | Sonner 化・テスト済み（完了） | 維持（`AuthAccountList` でもそのまま利用） | `pending=true` の間は全兄弟行へ `disabled` を伝播して同時操作を防止。操作対象行はローカル `isUpdating` でメニューボタンを `IconLoader2` 18px + `aria-busy="true"` + `disabled`、行に `opacity-60`（`!selected` 時）を適用。失敗時は `toast.error(t('update_failed'))` で通知しロック解除 |

> [!NOTE]
> **Phase 2 と Phase 5 の撤去境界（`feat/ui-migration/spec.md` Phase 5 との整合）**: Phase 2 の完了条件は、コンポーネント・ページ・hooks・テストにおける `@mantine/hooks` および `@mantine/notifications`（`notifications.show/update` 等）の **直接利用ゼロ** である。段階共存方針に従い、`app/[locale]/layout.tsx` の `<Notifications />`・`@mantine/notifications/styles.css` および `packages/frontend/package.json` の `@mantine/hooks`・`@mantine/notifications` パッケージ撤去は **Phase 5（Mantine 一括撤去）** で実施する。

---

## 6. テスト更新方針（ユニットテスト／E2E 運用）

Mantine 固有モックや DOM クラス依存（`svg.tabler-icon-*` 等）を廃し、WAI-ARIA ロール・アクセシブルネーム・テキスト中心のアサーションへ移行する。

### 6.1 既存テストの更新対象

> [!NOTE]
> 通知置換の検証スコープは **D1 案A 確定** により **3 ファイル 31 呼び出し**（`AuthAccountList` 1 + `AddHandleClient` 3 + `DeveloperPortal` 27）とする。

| テストファイル | 主な更新内容 |
| --- | --- |
| `components/__tests__/AuthAccountItem.test.tsx` | `vi.mock('@mantine/core')` を削除。選択ボタンがネイティブ `button` で、表示名・ハンドル・PDS の 3 `<span>` が `<span className="flex min-w-0 flex-1 flex-col">` で縦積みラップされ（表示名 `truncate`、ハンドル／PDS `[overflow-wrap:anywhere]`）、**`aria-labelledby` により表示名 + `@handle` のアクセシブルネームを持つこと**（英語ハードコード `"Select ..."` がないこと）および `disabled` 制御を検証。メニュー開閉は `AssociationItem.test.tsx` と同様に `fireEvent.keyDown(menuBtn, { key: 'Enter' })` を使用。メニューボタンは `role="button"` + `name: 'manage_account @user.test'`（`aria-haspopup="menu"`）、項目は `role="menuitem"` + `aria-disabled="true"`、削除確認は `role="dialog"` + キャンセル初期フォーカス + キャンセル時元メニューボタンへのフォーカス復帰を検証 |
| `components/__tests__/AuthAccountList.test.tsx` | `vi.mock('@mantine/core')` を削除。`svg.tabler-icon-dots-vertical` ベースのボタン取得（5 箇所）を `getAllByRole('button', { name: /Manage Account/i })` + `keyDown Enter` + `role="menuitem"` / `role="dialog"` へ更新。`vi.mock('sonner')` を追加し、boarding / completion 失敗時の `toast.error` 呼び出しを検証。さらに **(a) 初回利用確認（`confirmationRequired`）時の `FirstUseNotice` 内 `footer` と通常表示の法的リンクバー双方で同一の安全な `https:` 規約・プライバシーリンクが描画され非安全 URL が除外されること**、**(b) 削除成功後に次の行（末尾削除時は前の行、全件削除時は空状態の `input[name="handle"]`）へフォーカス復帰すること** を検証。既存の `first-use-notice` / `auth-account-select` / `express-countdown` / `Cancel and go back` リンク / `Departing for ...` 見出し / `Authenticating ... via ...` テキスト検証はすべて維持する（現行テストに `role="status"` アサーションは未実装のため、出発状態の `<span role="status" className="sr-only">` 置換に合わせて `role="status"` 検証を追加することも推奨） |
| `components/__tests__/AuthSuggestedAccountItem.test.tsx` | **D1 案A 確定** によりコンポーネントと同時に削除（通知置換残数は 3 ファイル 31 呼び出し） |
| `app/[locale]/add/__tests__/AddHandleClient.test.tsx` | `@mantine/notifications` モックを `sonner`（`toast.loading` / `toast.success` / `toast.error`）へ置換。エラー時 `toast.error('rate_limit')`、成功時 `toast.success`、callback 出発時 `toast.loading`（`duration: Infinity`, `dismissible: false`, `closeButton: false`）を検証 |
| `app/[locale]/developers/verify/__tests__/DeveloperPortal.test.tsx` | `@mantine/notifications` モックを `sonner`（`toast.loading` が ID を返すモック + `toast.success` / `toast.error`）へ置換し、全 15 件の通知アサーション（対象ファイル内 27 呼び出し：即時エラー 7 + OAuth 6 + file/DNS 6 + 取下げ 4〔成功は D5 確定の `toast.success`〕 + 設定更新 4）を `toast.*` + `{ id, description, dismissible, closeButton }` 検証へ更新 |

### 6.2 新規追加を推奨するテスト

- `FirstUseNotice.test.tsx`: `data-testid="first-use-notice"`、`aria-labelledby="first-use-title"`、`<bdi dir="ltr">` の origin 表示、`embedded` prop 切替、任意 `footer` スロット（規約・プライバシーリンク描画含む）。
- `CancelReturnLink.test.tsx`: `role="link"` + `href` 維持、クリック時の `window.location.replace` 呼び出し、`disabled` 時の `aria-disabled="true"`・遷移抑止。
- `CustomBadge.test.tsx`: `light` / `filled` / `dot` × `blue` / `teal` / `orange` / `gray` のマッピング（特に `DirectoryClient` の未選択カテゴリ `light`/`blue` が `variant="secondary"` + `border-foreground/15 bg-secondary text-foreground/80`、未選択タグ `dot`/`gray` が `variant="outline"` + `border-foreground/15 bg-transparent text-foreground/80` + muted dot、選択中 `filled`/`blue`・`gray` が `variant="info"` + ディレクトリ選択用上書き `border-primary/40 bg-primary/10 text-primary` にマップされること）、`dot` 時の `aria-hidden="true"` ドット描画、Mantine 非依存の確認。
- `alert.tsx` / `sonner.tsx` 検証: `Alert` の `warning` / `success` / `destructive`（subtle トークンクラス適用・`text-destructive/90` 非使用）、および `Toaster` のテーマ連動・`position="top-right"`・拡張ラッパー prop `closeButtonAriaLabel`（`ToasterProps & { closeButtonAriaLabel?: string }`）が `<Sonner>` のトップレベルへ漏れず `toastOptions.closeButtonAriaLabel` へ橋渡しされること（未指定時フォールバック `'Close'` / `toastOptions.closeButtonAriaLabel` 優先順位含む）・`richColors={false}`・`closeButton` 既定有効・`Escape` 押下時に非先頭トースト配下から先頭トーストへフォーカス退避することの確認。

### 6.3 検証方針・実ブラウザ確認・E2E ルール

- **静的検証・単体テスト（Phase 2 バッチ完了時必須）**:
  - `pnpm --filter frontend exec tsc --noEmit`、`pnpm --filter frontend lint`、`pnpm --filter frontend test` をすべて green にする。
  - 残存利用チェック（Phase 2 範囲＝直接利用ゼロ）: 移行対象ファイル・通知対象ファイル（**3 ファイル 31 呼び出し**：`AuthAccountList` / `AddHandleClient` / `DeveloperPortal`）・hooks 利用箇所および対応テストに、`@mantine/notifications`（`notifications.show/update` 等）および `@mantine/hooks` の直接利用が残っていないこと、および `AuthSuggestedAccountItem.tsx`・同テストが削除されていることを確認する（`app/[locale]/layout.tsx` の `<Notifications />` / `@mantine/notifications/styles.css` および `packages/frontend/package.json` からのパッケージ撤去は Phase 5 で実施）。
- **実ブラウザ確認（light / dark × 375 / 768 / 1280px、実装後デザインレビュー必須。成果物はリポジトリ直下の `ui-review/{task-id}/` に保存）**:
  - **UI Review 成果物の保存先（必須・例外なし）**: visual / visual_after_review_fix および実画面確認のスクリーンショット・計測結果・レビュー結果は必ずリポジトリ直下の `ui-review/{task-id}/` に保存する。`/tmp`・`/private/tmp`・`$HOME` 配下などタスク固有でない共有一時ディレクトリは保存先・参照元を全面禁止。違反成果物はレビュー対象外・PASSにしない。`ui-review/` は `.gitignore` に登録済みで Git 管理外。次工程のレビュー・修正・再確認も同じ `ui-review/{task-id}/` の成果物を参照する。
  - preflight 無効下の UA 既定スタイル漏れ（ボタン背景、リンク下線、フォーカスリングのクリップ、`PassportBook` 紙面とのコントラスト）。
  - **destructive Alert の light / dark コントラスト**: light 薄赤地 `#fef2f2` 上の文字 `#b91c1c`（5.91:1 ≥ 4.5:1）と dark `#2c0b0e` 上の `#fca5a5`（9.53:1）を computed style で実測確認。
  - **Sonner の本番 CSP 対応・unlayered CSS 上書き・キーボード／タイマー挙動**:
    - **本番 CSP 下（`style-src 'self' 'nonce-...'`、`'unsafe-inline'` なし：`next build` + `next start` または本番相当 CSP ヘッダ下）**で、静的 import した `sonner/dist/styles.css` により Sonner 基盤スタイル（固定配置・スタック展開／折り畳み・閉じるボタン配置・モバイル幅）が欠落なく描画され、かつ `globals.css` の高詳細度 unlayered 完全セレクタ（§4.1：`[data-sonner-toast][data-styled='true']` 込み・dark `(0,6,0)`〜`(0,7,0)`・閉じるボタン `:hover` `(0,6,0)`/`(0,7,0)`・`:focus-visible` `(0,6,0)`、角丸 `var(--radius)`・フォント `var(--font-geist-sans)` 適用）が枠線・`[data-title]`・`[data-description]` 文字色（light/dark）・閉じるボタン通常／`:hover`・`:focus-visible` 2px リングを上書きしていることを computed style で実測確認する（開発環境の動的 `<style>` 後置下でも詳細度で確実に勝つこと。なお、本番 CSP 下でブロックされる `__insertCSS()` 由来の CSP 違反コンソールエラーは §8-6 の既知残課題として描画欠落の有無と切り分けて確認する）。
    - `Alt+T` でリスト展開・`<ol>` フォーカス → `Tab` で各トースト・閉じるボタンへ遷移し、**`Escape` で折り畳みのみ（個別削除されない）かつ非先頭トースト配下にフォーカスがあった場合は可視の先頭トーストへ退避し、折り畳み後の `Tab` でも非先頭トーストの閉じるボタンが不可視のままフォーカスされないこと（`visibility: hidden`）**を確認する。
    - 閉じるボタン（既存 6 言語訳 `aria-label`）の Enter / Space で個別解除、`loading` 中は閉じるボタン非表示、タイマー停止が hover・`Alt+T` 展開中・ポインタ操作中で機能すること（フォーカス単独では停止せず、`Escape` 折り畳み後は再開すること）、320–375px 折り返し・200% 拡大で見切れなしを確認する。
  - **初回確認 `FirstUseNotice` の `footer` と通常バーの法的リンク**: 初回・通常とも同じ安全な `https:` 規約・プライバシーリンクが表示され、フォーカスリングとタップ領域（`min-h-9`）が確保されていることを確認。
  - **削除成功後のフォーカス復帰**: 複数行の中間行・末尾行・最終 1 行を削除し、それぞれ次の行・直前の行・空状態の `input[name="handle"]` へフォーカスが移ることを確認。
  - **ディレクトリチップ配色**: `CustomBadge` 経由の未選択カテゴリが `secondary`、未選択タグが `outline` + muted dot、選択中が primary tint（`bg-primary/10 text-primary`）で描画されることを確認。
  - **`prefers-reduced-motion: reduce`**: `.animate-slide-in` 適用要素（`AuthAccountItem` / `AssociationItem`）が `opacity: 1`・アニメーションなしで即時表示されることを確認。
- **E2E**: ユーザーの UI 承認が得られるまで実行・更新しない（承認前報告は「UI確認待ち・E2E未実施」）。

---

## 7. ユーザー確定事項（Decisions Confirmed）

Phase 0 設計レビューにおいて、以下の **D1〜D7 はすべて案 A（推奨）でユーザー確定済み** である。本書の本文・テスト更新方針・受け入れ条件はすべて以下の確定内容に整合させている。

| ID | 論点 | 確定ステータス | 確定内容（案 A） | 却下案（記録用） |
| --- | --- | --- | --- | --- |
| **D1** | `AuthSuggestedAccountItem` の扱い | **確定（案 A）** | 未参照コンポーネントとテスト（`AuthSuggestedAccountItem.tsx` / `.test.tsx`）を削除し移行対象から除外（通知置換は **3 ファイル 31 呼び出し**） | 案 B: 存続させて移行（4 ファイル 33 呼び出し） |
| **D2** | `CustomBadge` の Phase 2 での扱いとディレクトリ選択色整合 | **確定（案 A）** | Phase 2 では `CustomBadge` を Mantine 非依存アダプタへ書き換え、`light`/`blue` → `variant="secondary"`、`dot`/`gray` → `variant="outline"` + muted dot、`filled`/`blue\|gray` → `variant="info"`（primary tint）へマップ（`ExampleAppClient` は Phase 4 で直接 `<Badge variant="info">` 置換、Phase 5 で `CustomBadge` 削除） | 案 B: Phase 2 で呼び出し元 3 ファイル（8 箇所）も先行修正し即削除 |
| **D3** | `FirstUseNotice` の視覚トーン | **確定（案 A）** | `border-primary/20 bg-primary/5` の primary tint 情報パネル＋枠付きモノスペース origin ボックス（§3.4。旧 `#b58a32`・グロー・グラデタイル廃止） | 案 B: `border-brand-gold-ink/40` 等の控えめな金線アクセント残置 |
| **D4** | Sonner `<Toaster>` の表示位置と閉じるボタン | **確定（案 A）** | `position="top-right"` + `closeButton` 有効（loading トーストのみ非表示）で旧 Mantine 挙動に統一 | 案 B: `bottom-right` へ変更 |
| **D5** | `DeveloperPortal` 取り下げ成功通知の色・種別 | **確定（案 A）** | `toast.success` に統一（タイトル `success_title` と意味一致） | 案 B: `toast.info` で青系維持 |
| **D6** | `AuthAccountItem` 選択ボタンのアクセシブルネーム | **確定（案 A）** | 英語ハードコード `aria-label` を廃止し、表示名 + `@handle` の両 `<span>` を参照する **`aria-labelledby`**（`{displayName} @{item.handle}`）を採用（新規 i18n キー不要・WCAG 2.5.3 準拠） | 案 B: `Auth` 名前空間に新規 i18n キー追加 |
| **D7** | `useDisclosure` の置換方式 | **確定（案 A）** | `AuthAccountItem` も既移行 3 箇所と同じ `useState(false)` に統一し、ラッパー hook は新設しない | 案 B: `src/hooks/useDisclosure.ts` を新設 |

---

## 8. 残課題一覧（Phase 0〜5 の技術・運用ギャップ）

1. **Phase 1 プリミティブの小修正（§1.2）**: `globals.css`（`destructive` subtle/border トークン追加、Sonner 高詳細度 unlayered 完全セレクタ群〔`[data-sonner-toast][data-styled='true']` 込み・dark `(0,6,0)`〜`(0,7,0)`・閉じるボタン `:hover`/`:focus-visible`・実在変数 `var(--radius)` / `var(--font-geist-sans)` 参照含む〕および折り畳み非先頭トースト子要素 `visibility: hidden` 追加）、`alert.tsx`（`warning`/`success` 追加、`AlertTitle` の `tracking-tight` 削除・`font-semibold` 化、`destructive` の subtle トークン化による light AA 確保・`text-destructive/90` 削除）、`badge.tsx`（`info` 追加）、`card.tsx`（`shadow-none`）、`dialog.tsx`（`rounded-xl`、`dark:bg-black/60`）、`checkbox.tsx`（`outline-hidden`）、`dropdown-menu.tsx`（`destructive` focus の AA 確保）、`sonner.tsx` + `layout.tsx`（本番 CSP 対応のための `sonner/dist/styles.css` 静的 import、Tabler アイコン・`position="top-right"`・`closeButton` 有効、`sonner.tsx` ラッパー型を `ToasterProps & { closeButtonAriaLabel?: string }` へ拡張して `toastOptions.closeButtonAriaLabel` へ橋渡しし `layout.tsx` から既存 6 言語訳 `Directory.filter_close` を注入、`Escape` 時非先頭トーストからのフォーカス退避）。
2. **`globals.css` の unlayered `.animate-slide-in` 対策（Phase 2 必須・延期不可）**: `.animate-slide-in` は unlayered の `opacity: 0; animation: slideInLeft ...` であり、Tailwind v4 の `@layer utilities` に属する `motion-reduce:animate-none` ではカスケード上絶対に上書きできない。Phase 5 への延期は不可とし、**Phase 2 必須** として `globals.css` の `.animate-slide-in` 直下に unlayered の `@media (prefers-reduced-motion: reduce) { .animate-slide-in { opacity: 1; animation: none; } }` を追加する。
3. **`AssociationList.module.css` の残存 `--mantine-*` 整理（スコープ限定）**: Phase 2 の `AuthAccountList` 移行時における置換対象は **出発演出スコープ（`.routeTrack::after` / `.expressCancelButton[data-paused="true"]` の `--mantine-primary-color-filled` → `var(--primary)`〔TSX 側へ移行したルールは削除可〕、`.routeNode` の `--passport-ink` → `var(--brand-ink)`、および `.departureStub` / `.routeTrack::before` の破線色 `var(--border)` ベース化）に限定** し、旧 `.firstUse*` / `.legal*` / `.warning` / `.rows` 等の未使用ルールは参照ゼロを確認のうえ削除する。**classic `PassportBook` 用 `.book` / `.cover` の `--mantine-primary-color-filled` は Phase 4/5 の `classic` variant 撤去まで変更しない**（`.cover` は `color: white` 背景のため `var(--primary)` にすると dark `#80abdd` 上でコントラストが破綻する。固定紺が必要になった場合は `var(--brand-navy)` を使用する）。
4. **`PassportBook` / `PassportPage` の `classic` variant 撤去時期**: `AuthAccountList` を `refreshed` へ移行した後も、`add/page.tsx` と `share/[token]/page.tsx` が既定の `classic`（`@mantine/core` 依存）を使用している。`PassportBook.tsx` からの Mantine 完全削除および `AssociationList.module.css` の classic 用 `.book` / `.cover` 撤去は Phase 4（両ページ移行後）〜Phase 5 に実施する。
5. **Phase 2-2 通知置換と独立レビュー境界**: `AuthAccountList` / `AddHandleClient` / `DeveloperPortal`（3 ファイル 31 呼び出し）の通知置換は状態遷移ロジックに触れるため、デザインレビューとは別に独立ロジックレビュー（`reviewer`）を通す。
6. **Sonner 関連の後続課題（i18n・本番 CSP `__insertCSS()`・Phase 5 CSP 整理）**:
   - `toastOptions.closeButtonAriaLabel` は `sonner.tsx` の拡張ラッパー prop `closeButtonAriaLabel`（`ToasterProps & { closeButtonAriaLabel?: string }`）経由で既存 6 言語訳 `Directory.filter_close` を橋渡しして Phase 2 内に多言語化できるが、`containerAriaLabel`（既定 `"Notifications"`）に対応する既存 i18n キーは 6 言語辞書に未定義のため、Phase 2 では既定値を維持し、必要時に新規 i18n キー追加のユーザー承認を得て別タスクで対応する。
   - **`sonner@2.0.8` `__insertCSS()` の本番 CSP 残課題**: `app/[locale]/layout.tsx` での `sonner/dist/styles.css` 静的 import により、本番 CSP（`style-src 'self' 'nonce-...'`）下でも Sonner の描画・レイアウト適用自体は担保される一方、`sonner/dist/index.mjs` はクライアント読み込み時に毎回 `__insertCSS()` で `nonce` なしの `<style>` 要素を `<head>` へ動的挿入するため、本番 CSP 下ではブロックに伴う **CSP 違反コンソールエラー（および CSP レポート設定時の違反送信）** が残課題として残る。Phase 5 の CSP 整理までに上流 `sonner` の CSS 注入分離／`nonce` 対応状況を確認し、必要に応じてバージョン更新・パッチ適用・代替手段を検討する。
   - Phase 5 で `src/lib/csp.ts` の `style-src-attr 'unsafe-inline'` を見直す際は、Sonner が `<ol>` / `<li>` へ設定するインライン CSS 変数（`style` 属性）がそれに依存している点を考慮する。
7. **計画ドキュメント間の表記ズレ・改訂方針（2027-01-01 に `spec.md` 側の表記ズレは整合済み）**:
   - `feat/ui-migration/spec.md` のパイロット仕様の保存先参照は `feat/ui-migration/design-system.md` → 実ファイル `feat/design-system.md` へ修正済み（2027-01-01）。
   - `feat/ui-migration/spec.md` の `next-themes` 記載は、実装済みの Phase 1 テーマ記述（自前 `ThemeProvider`・`ThemeScript`・localStorage キー `theme`、`next-themes` 依存なし）へ整合済み（2027-01-01）。未着手工程（Phase 3/5）の将来計画は変更していない。
   - `feat/design-system.md` §5.1 の `a` リセット記載は、実コードでは `a[class]` へ洗練済み。
   - `feat/design-system.md` §1.3 のエラー Alert 記載 `border-destructive/40 bg-destructive/10 text-destructive` は light 薄赤地上で AA 4.5:1 未満（4.13:1）となるため、本書 §1.2 の `--destructive-subtle` / `--destructive-subtle-foreground` / `--destructive-border`（5.91:1）で上書き確定する。
   - **`feat/design-system.md` §4 DropdownMenu `destructive` の AA 対応差分**: `feat/design-system.md` §4 では `destructive item` を `text-destructive focus:bg-destructive/10 focus:text-destructive` としているが、light 時の赤文字 `#dc2626` on `bg-destructive/10` は約 4.13:1 で AA 4.5:1 未満のため、本書 §1.2 では `AssociationItem.tsx` と同一の `data-[variant=destructive]:focus:bg-destructive data-[variant=destructive]:focus:text-destructive-foreground`（light 4.8:1 / dark 6.1:1、アイコン `text-current` 追従）へ上書き確定する。
   - **`feat/design-system.md` §4 Badge の `info` variant 追加差分**: `feat/design-system.md` §4 の Badge variant 一覧には `info` の記載がないが、同 §1.3 の選択中チップ規定（`bg-primary/10 text-primary`）および `DirectoryClient` 選択中チップ・`ExampleAppClient` 情報バッジとの整合のため、本書 §1.2・§3.6 で `info`（`border-primary/20 bg-primary/10 text-primary`、AA: light 9.72:1 / dark 6.29–7.37:1）を追加確定する。
   - **`feat/design-system.md` §2.1〜§2.3・§8 の H2 規約改訂方針**: `feat/design-system.md` は現状「H1 / H2 のみ `font-heading` + `font-bold`（Section title は 24px）」と HTML 要素と視覚スケールを一対一で記述しているが、後続の改訂時に **視覚スケール（Section title = `font-heading text-2xl font-bold`）と HTML 見出し階層（`<h2>`）を区別** し、`FirstUseNotice`（§3.4）のようにページ `<h1>` 直下で文書アウトライン・`aria-labelledby` 上 `<h2>` を維持する必要があるコンパクトなカード／通知パネル見出しでは Geist `text-base font-semibold` を例外許容する旨を追記する。

---

## 9. Phase 2 受け入れ条件 / デザインレビューチェックリスト

### Phase 1 整合・グローバル CSS
- [ ] `globals.css` に `--destructive-subtle` / `--destructive-subtle-foreground` / `--destructive-border`（light `#fef2f2` / `#b91c1c`〔5.91:1〕/ `#fecaca`、dark `#2c0b0e` / `#fca5a5`〔9.53:1〕/ `#7f1d1d`）と `@theme inline` マッピングが定義されている。
- [ ] `globals.css` の unlayered `.animate-slide-in` 直下に `@media (prefers-reduced-motion: reduce) { .animate-slide-in { opacity: 1; animation: none; } }` が **Phase 2 必須修正** として追加されている。
- [ ] `alert.tsx` に `warning` / `success` variant があり、`destructive` が上記 subtle トークン（`text-destructive/90` 不使用）で light/dark とも AA 4.5:1 以上を満たし、`AlertTitle` に `tracking-tight` がなく `font-semibold` である。
- [ ] `badge.tsx` に `info` variant があり、`card.tsx` が `shadow-none`、`dialog.tsx` が `rounded-xl` + `dark:bg-black/60`、`checkbox.tsx` が `focus-visible:outline-hidden`、`dropdown-menu.tsx` の `destructive` focus が AA を満たしている。
- [ ] `sonner.tsx` + `layout.tsx` + `globals.css` が、本番 CSP（`style-src 'self' 'nonce-...'`）対応のための **`layout.tsx` での `import 'sonner/dist/styles.css'` 静的 import（`./globals.css` より前）**、Tabler 16px アイコン・**`position="top-right"` + `closeButton` 有効（D4 確定）**・**`sonner.tsx` ラッパー型拡張（`ToasterProps & { closeButtonAriaLabel?: string }`、`...props` から分離して `toastOptions.closeButtonAriaLabel` へ橋渡し）と `layout.tsx` からの既存 6 言語訳 `Directory.filter_close` 注入**・**実在変数 `var(--radius)` / `var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif` を用いる §4.1 の完全高詳細度 unlayered セレクタ群（`[data-sonner-toast][data-styled='true']` 込み、dark 用 `[data-sonner-theme='dark']` 込み `(0,6,0)`〜`(0,7,0)`〔`(0,5,0)` 以上〕、閉じるボタン `:hover` `(0,6,0)`/`(0,7,0)` > Sonner `(0,5,0)`、閉じるボタン `:focus-visible` `(0,6,0)` > Sonner `(0,4,0)`、折り畳み非先頭トースト子要素 `visibility: hidden` `(0,6,0)`）**・**`Escape` 時の非先頭トースト配下からのフォーカス退避** で構成され、本番 CSP 下・開発環境下（動的 `<style>` 後置）の双方で Sonner 既定 CSS に負けないことが確認されている（`__insertCSS()` ブロック時の CSP 違反エラーは §8-6 残課題として追跡）。

### Phase 2 共通コンポーネント・通知・hooks
- [ ] `AuthSuggestedAccountItem.tsx` および `AuthSuggestedAccountItem.test.tsx` が削除されている（D1 確定）。
- [ ] `AuthAccountItem` / `AuthAccountList` / `FirstUseNotice` / `CancelReturnLink` / `CustomBadge` から `@mantine/core`, `@mantine/hooks`, `@mantine/notifications` の import と `--mantine-*` 参照が除去されている。また `AssociationList.module.css` の `--mantine-primary-color-filled` 置換が出発演出スコープ（`.routeTrack::after` / `.expressCancelButton` 等）に限定され、classic `PassportBook` 用 `.book` / `.cover` は Phase 4/5 まで未変更（固定紺が必要な場合も `var(--brand-navy)` のみ）であることが確認されている。
- [ ] `AuthAccountItem` がネイティブ `<button>` 選択 + **表示名・ハンドル・PDS の 3 `<span>` を `<span className="flex min-w-0 flex-1 flex-col">` で縦積みラップし、表示名 `truncate`・ハンドル／PDS `[overflow-wrap:anywhere]` を `AssociationItem` と揃えた構造** + **表示名と `@handle` を含む `aria-labelledby`（D6 確定・英語ハードコード `"Select ..."` 廃止）** + **`useState(false)` 統一（D7 確定・ラッパー hook なし）** + `AssociationItem` と同一の `Avatar` / タイポ / `DropdownMenu` / 削除確認 `Dialog`（キャンセル初期フォーカス）になっており、**削除キャンセル時は元メニューボタン、削除成功時は次の行（末尾時は前の行、全件削除時は `input[name="handle"]`）へフォーカス復帰する**。
- [ ] `AuthAccountList` が `PassportBook variant="refreshed"`、shadcn `Alert variant="warning"`、shadcn `Button variant="outline" size="sm"` の手動切替ボタンを使用し、**初回確認（`FirstUseNotice` の `footer`）と通常表示（法的リンクバー）で同一の安全な `https:` 規約・プライバシーリンクを描画する**。Express Pass のカウントダウン・一時停止・bfcache 解除ロジックに回帰がない。
- [ ] `FirstUseNotice` が primary tint 情報パネル（D3 確定、`#b58a32`・グロー・グラデタイル廃止）と Geist `text-base font-semibold` の `<h2>`（H2 規約の明示的例外）で構成され、`data-testid="first-use-notice"`・`aria-labelledby="first-use-title"`・`<bdi dir="ltr">`・`embedded` 切替・`footer` スロット描画を維持している。
- [ ] `CancelReturnLink` が実 `<a href>` を維持し、`disabled` 時に `aria-disabled="true"` と遷移抑止が機能する。
- [ ] `CustomBadge` が Mantine 非依存アダプタ（D2 確定）として 8 箇所の既存呼び出し（`light`/`filled`/`dot`）を正しく表示し、**`DirectoryClient` の未選択カテゴリ（`light`/`blue`）が `variant="secondary"` + `border-foreground/15 bg-secondary text-foreground/80`、未選択タグ（`dot`/`gray`）が `variant="outline"` + `border-foreground/15 bg-transparent text-foreground/80` + muted dot（`dot` は全色共通でこの border・bg-transparent・text-foreground/80 を適用）、選択中（`filled` の `blue`/`gray`）が `variant="info"` + ディレクトリ選択用上書き `border-primary/40 bg-primary/10 text-primary`** で `design-system.md` §1.3 と整合し（§1.2 の `info` 基本定義 `border-primary/20 bg-primary/10 text-primary` は維持）、`dot` に `aria-hidden="true"` がある。
- [ ] 残存通知 **3 ファイル 31 呼び出し**（`AuthAccountList` 1 / `AddHandleClient` 3 / `DeveloperPortal` 27；取下げ成功は D5 確定の `toast.success`）がすべて Sonner へ直接置換され、**Phase 2 範囲の直接利用（コンポーネント・ページ・hooks・テスト）において `@mantine/notifications` および `@mantine/hooks` がゼロ** であること（`app/[locale]/layout.tsx` の `<Notifications />`・`@mantine/notifications/styles.css` および `packages/frontend/package.json` からの `@mantine/notifications`・`@mantine/hooks` パッケージ撤去は Phase 5 で実施）。また loading → success / error 遷移で ID 更新・`dismissible` / `closeButton` 切替・コントラスト・キーボード／タイマー挙動（`Alt+T` 展開 → `Tab` 巡回、`Escape` は折り畳みのみ＋非先頭トースト配下からのフォーカス退避＋折り畳み中非先頭閉じるボタンの不可視フォーカス防止、閉じるボタンで個別解除、自動消去タイマー停止は hover・`Alt+T` 展開中・ポインタ操作中・タブ非表示中のみでフォーカス単独では停止しない）が正しく機能する。
- [ ] 全インタラクティブ要素で同一の 2px フォーカスリング（forced-colors 対応）がクリップされずに表示され、全アイコンが Tabler 16/18px・`strokeWidth={1.75}`（極小 `text-xs` 内外部リンク 14px、およびモチーフ固有 SVG である `AuthAccountList` の `lucide-react` `Plane` / `Globe`・`PassportCard` の `Pause` / `Plane` / `UserRound` のみ例外）に統一されている。
- [ ] `tsc --noEmit` / `lint` / ユニットテスト（§6.1〜6.2 更新・追加分含む）がすべて green であり、実ブラウザ（light / dark × 375 / 768 / 1280px）で §6.3 の全項目（UA 既定スタイル漏れ、destructive Alert AA 実測、**本番 CSP 下および開発環境下での Sonner 静的 CSS 読み込み・高詳細度 unlayered 完全セレクタ上書き〔dark・close button `:hover`/`:focus-visible` 含む〕・キーボード／フォーカス遷移・タイマー挙動**、初回／通常法的リンク、削除後フォーカス復帰、ディレクトリ選択色、`prefers-reduced-motion: reduce`）を確認済みである（E2E はユーザー UI 承認後のみ実施）。
