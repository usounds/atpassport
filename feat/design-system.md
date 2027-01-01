# Mantine → shadcn/ui デザインシステム（パイロット）

- 対象: トップページ（`/[locale]/page.tsx` + `home.module.css`）、`Header`、`Footer`、共通トークン（`globals.css`）
- 方針: shadcn/ui 標準ルック（zinc ベース + ブランド navy primary）。Mantine の見た目は再現しない。機能・情報構造・i18n キー・リンク先・a11y は維持。
- 色値は WCAG AA 検証を優先し hex で指定する（Tailwind v4 / shadcn の CSS 変数は hex をそのまま受け付ける）。コントラスト比は目安値。

---

## 1. カラートークン（light / dark）

### 1.1 shadcn 基本トークン

`:root` に light、`.dark` に dark を定義する。

| トークン | light | dark | 用途・コントラスト要点 |
| --- | --- | --- | --- |
| `--background` | `#ffffff` | `#09090b` | ページ背景（zinc-950） |
| `--foreground` | `#09090b` | `#fafafa` | 本文（対背景 19:1 以上） |
| `--card` | `#ffffff` | `#18181b` | カード面（zinc-900） |
| `--card-foreground` | `#09090b` | `#fafafa` | カード本文 |
| `--popover` | `#ffffff` | `#18181b` | Dropdown / Popover / Tooltip 面 |
| `--popover-foreground` | `#09090b` | `#fafafa` | 同上 |
| `--primary` | `#193963` | `#80abdd` | passportNavy。dark は既存 blue-4 で可視性確保。`text-primary`（リンク・アクティブナビ等）のテキストアクセント用。Button default は `--brand-navy` 固定を使う（§3.1） |
| `--primary-foreground` | `#ffffff` | `#081a30` | light 11.6:1、dark 7.3:1 |
| `--secondary` | `#f4f4f5` | `#27272a` | ニュートラル面 |
| `--secondary-foreground` | `#18181b` | `#fafafa` | 16:1 以上 |
| `--muted` | `#f4f4f5` | `#27272a` | 補足面・TabsList・Skeleton 等 |
| `--muted-foreground` | `#5f6470` | `#a1a1aa` | 補足文字。白 5.9:1 / muted 上 5.3:1、dark は背景 7.7:1・card 上 6.8:1 |
| `--accent` | `#f4f4f5` | `#27272a` | hover 面 |
| `--accent-foreground` | `#18181b` | `#fafafa` | 同上 |
| `--destructive` | `#dc2626` | `#f87171` | エラー。白文字 4.8:1 / dark 文字は `#2b0909` |
| `--destructive-foreground` | `#ffffff` | `#2b0909` | dark 6.1:1 |
| `--border` | `#e4e4e7` | `#27272a` | 罫線・区切り（装飾用。入力境界には使わない） |
| `--input` | `#8b9099` | `#71717a` | 入力枠。非テキスト 3:1 確保（白 3.2:1 / dark 4.1:1） |
| `--ring` | `#193963` | `#80abdd` | フォーカスリング。`ring-offset-2 ring-offset-background` と併用 |
| `--radius` | `0.625rem` | 同左 | 単一 radius トークン（sm=6 / md=8 / lg=10 / xl=14px に派生） |

補足:
- 既存のコントラスト調整値（gray.6、orange.9、dark dimmed `#9a9a9a`）は上表の `--muted-foreground` / semantic へ移植する。
- `--primary` は light/dark で従来どおり（light `#193963` / dark `#80abdd`）だが、**Button の default variant は `--primary` を使わず `--brand-navy`（`#193963` 固定）にする**（テーマでボタン背景色がぶれないため）。`text-primary` はリンク・アクティブナビ等のテキストアクセントに残す。`--primary` を使う他コンポーネントの hover は `bg-primary/90`、active は `bg-primary/80` とし、light・dark とも文字コントラスト 4.5:1 以上を維持する。
- `--chart-*` / `--sidebar-*` は今回未使用。生成されたままにせず、必要になるまで参照しない。

### 1.2 ブランド補助・パスポートモチーフ

| トークン | light | dark | 用途 |
| --- | --- | --- | --- |
| `--brand-navy` | `#193963` | 同左 | イラスト・表紙。dark の文字色には使わない |
| `--brand-ink` | `#193963` | `#b8d6f6` | リンク・強調テキスト（旧 `--passport-ink` の後継） |
| `--brand-gold` | `#f3d27a` | `#f3d27a` | 紺表紙上の金箔・暗所装飾（紺上 7.9:1、dark 背景上 13.5:1） |
| `--brand-gold-ink` | `#8d6a24` | `#f3d27a` | 明所の金文字・金線（白上 4.96:1、muted 上 4.51:1） |
| `--brand-paper` | `#fffdf7` | 同左 | 紙面モチーフ専用（PassportBook / PassportVisual の紙面のみ） |

gold / 黄土色・クリームの確定方針:
- **gold は残すが用途を限定する。** 許可するのは **PassportVisual / PassportBook / ExtensionSection の `on-brand` Badge** などパスポートモチーフ面に限定する。汎用 UI（ボタン、リンク、フォーカス、通常バッジ、Alert、アクティブナビ）からは外す。アクティブナビや CTA アイコンは `primary` / `primary-foreground` を使う。旧 STEP スタンプは Steps の番号ルート移行で廃止した（§7.1）。
- **アドホック値の整理:** light 用の `#b58a32` / `#97722c` / `#8d6a24` は廃止し、文字・線には `var(--brand-gold-ink)` のみ使う（前 2 値は小文字で AA 未達のため採用しない）。未使用の `--at-gold: #FFD700` は削除。
- **クリーム `#fffdf7` は汎用背景から外す。** steps / secondary CTA の背景は `bg-card` / `bg-background` に変更し、クリームは `--brand-paper` として紙面モチーフ内に限定する。
- **互換:** 未移行コンポーネント向けに `--passport-gold: var(--brand-gold)` を同値エイリアスとして残してよい（Phase 5 で削除）。PassportVisual は移行済みで `--brand-*` を使う。新規コードは `--brand-gold` / `--brand-gold-ink` を使う。

### 1.3 セマンティック（success / warning）

| トークン | light | dark |
| --- | --- | --- |
| `--success` | `#15803d`（白文字 5.0:1） | `#4ade80` |
| `--success-foreground` | `#ffffff` | `#052e16` |
| `--success-subtle` | `#ecfdf5` | `#0c2719` |
| `--success-subtle-foreground` | `#166534`（6.7:1） | `#86efac` |
| `--success-border` | `#a7f3d0` | `#166534` |
| `--warning` | `#a63c06`（旧 orange.9。白文字 6.4:1） | `#ffa94d` |
| `--warning-foreground` | `#ffffff` | `#2a1500` |
| `--warning-subtle` | `#fff4e6` | `#2a1a0a` |
| `--warning-subtle-foreground` | `#a63c06`（subtle 上 5.9:1） | `#ffc078` |
| `--warning-border` | `#ffd8a8` | `#7c3f12` |

- エラー Alert は `border-destructive/40 bg-destructive/10 text-destructive`（light は `bg-red-50` 相当でも可）。info Alert は `primary` 系の tint を使う。
- 多色使いはカテゴリバッジ等で増やさない。カテゴリチップは `secondary` / `outline`、選択状態は `bg-primary/10 text-primary` の単色系に統一する。

### 1.4 `@theme inline` へのマッピング

`globals.css` に `@custom-variant dark (&:is(.dark *));` と合わせて定義する。

```css
@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-card: var(--card);
  --color-card-foreground: var(--card-foreground);
  --color-popover: var(--popover);
  --color-popover-foreground: var(--popover-foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-secondary: var(--secondary);
  --color-secondary-foreground: var(--secondary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-accent: var(--accent);
  --color-accent-foreground: var(--accent-foreground);
  --color-destructive: var(--destructive);
  --color-destructive-foreground: var(--destructive-foreground);
  --color-border: var(--border);
  --color-input: var(--input);
  --color-ring: var(--ring);
  --color-brand-navy: var(--brand-navy);
  --color-brand-ink: var(--brand-ink);
  --color-brand-gold: var(--brand-gold);
  --color-brand-gold-ink: var(--brand-gold-ink);
  --color-brand-paper: var(--brand-paper);
  --color-success: var(--success);
  --color-success-foreground: var(--success-foreground);
  --color-warning: var(--warning);
  --color-warning-foreground: var(--warning-foreground);
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
  --font-heading: var(--font-display); /* 自己参照回避のため heading エイリアス */
  --radius-sm: calc(var(--radius) - 4px);
  --radius-md: calc(var(--radius) - 2px);
  --radius-lg: var(--radius);
  --radius-xl: calc(var(--radius) + 4px);
}
```

フォント変数名は既存 `layout` の定義に合わせる。`font-display` ユーティリティが必要なら `--font-heading` 経由の `font-heading` を標準とし、`--font-display` の自己参照を避ける。

---

## 2. タイポグラフィ

### 2.1 フォント割り当て

- **sans（Geist）**: 本文、ラベル、UI、サブ見出し、ボタン、ナビ
- **mono（Geist Mono）**: ステップ番号（01〜03）、メタ情報、コード
- **heading（Zen Maru Gothic = 既存 `--font-display`）**: page title / section title のみ（`font-heading`）
- 日本語フォールバックは既存スタックを維持。Zen Maru Gothic の適用は H1 / H2 と close タイトルに限定し、H3 以下は Geist。

### 2.2 サイズ階層（統一スケール）

| 階層 | クラス目安 | size | line-height | weight | 用途 |
| --- | --- | --- | --- | --- | --- |
| Display / Page title (h1) | `font-heading text-[clamp(1.75rem,4.6vw,3rem)] leading-[1.3] font-bold` | 28→48px | 1.3 | 700 | トップヒーロー、各ページ H1 |
| Section title (h2) | `font-heading text-2xl leading-[1.4] font-bold` | 24px（必要なら `md:text-[1.75rem]`） | 1.4 | 700 | steps / FAQ / closing 見出し |
| Lead | `text-lg leading-[1.8] text-muted-foreground` | 18px | 1.8 | 400 | ヒーロー導入文 |
| Subsection (h3) | `text-lg leading-normal font-semibold` | 18px | 1.5 | 600 | ステップタイトル、カード見出し |
| Body | `text-base leading-[1.75]` | 16px | 1.75 | 400 | 本文 |
| Small | `text-sm leading-[1.6]` | 14px | 1.6 | 400 | 説明、FAQ 回答、フォーム、ボタン |
| Label | `text-sm leading-[1.4] font-medium` | 14px | 1.4 | 500 | フォームラベル、ナビ、タブ |
| Caption | `text-xs leading-[1.5] text-muted-foreground` | 12px | 1.5 | 400 | フッター、メタ、補足 |
| Step number | `font-mono text-xl font-semibold tabular-nums` | 20px | — | 600 | Steps の番号 `01`〜`03`（`size-12 rounded-lg bg-primary text-primary-foreground` の枠内） |

### 2.3 bold / semibold ルール

- **700（bold）**: page title / section title（`font-heading`）、ExtensionSection 見出し、ブランドワードマークのみ。本文・カード説明・FAQ 回答では使わない。
- **600（semibold）**: subsection（h3）、Accordion トリガー、フォームラベル、ナビのアクティブ、Badge、ロゴ隣接などの限定ラベル。
- **500（medium）**: ボタン、通常ナビ、タブ、テーブルヘッダ、リンク。
- **400（normal）**: 本文、small、caption、メニュー項目。
- インラインの `<strong>` は重要語の限定強調のみ。`font-extrabold` / `font-black` は不使用。
- letter-spacing は原則 normal。日本語見出しに `tracking-tight` を使わない。CTA の旧 `0.025em` は廃止。

---

## 3. ボタンシステム

`components/ui/button.tsx` を唯一のソースとし、画面固有の上書き（`.cta`, `.secondaryCta` 等）は全廃する。

### 3.1 variants

| variant | 見た目 | 用途 |
| --- | --- | --- |
| `default` | `bg-brand-navy text-white hover:bg-brand-navy/90 active:bg-brand-navy/80 border border-transparent shadow-none` | 主 CTA。light/dark 固定 navy `#193963`（白 11.6:1、テーマで背景色がぶれない） |
| `inverse` | `bg-white text-brand-navy hover:bg-white/90 active:bg-white/80 shadow-none focus-visible:ring-white focus-visible:ring-offset-brand-navy` | 紺面（ExtensionSection 等）用。白地 + navy 文字、focus は白リング + navy オフセット |
| `secondary` | `bg-secondary text-secondary-foreground hover:bg-secondary/80 shadow-none` | 補助操作 |
| `outline` | `border border-input bg-background text-foreground shadow-none hover:bg-accent hover:text-accent-foreground` | 副次 CTA（トップの「アプリを見る」） |
| `ghost` | `text-foreground hover:bg-accent hover:text-accent-foreground shadow-none` | ヘッダーアイコン、ナビ |
| `destructive` | `bg-destructive text-destructive-foreground hover:bg-destructive/90 shadow-none` | 削除・危険操作 |
| `link` | `text-primary underline-offset-4 hover:underline` | テキストリンク |

- ボタンは **枠線・影・角丸・padding を画面側で追加しない**。旧 primary の枠線・影（`0 3px 8px`）は廃止。
- 角丸は全 variant `rounded-md` 固定。`rounded-full` のボタンは作らない。
- 文字は `text-sm font-medium tracking-normal`。アイコンと文字の間隔は `gap-2`。

### 3.2 sizes

| size | 高さ | padding / 幅 | 用途 |
| --- | --- | --- | --- |
| `sm` | `h-8`（32px） | `px-3` | フィルタ、テーブル内、狭い場所 |
| `default` | `h-9`（36px） | `px-4 py-2` | 標準 |
| `lg` | `h-10`（40px） | `px-6` | ヒーロー / closing CTA |
| `icon` | `h-9 w-9`（36px） | — | アイコンボタン（aria-label 必須） |

- モバイルの主 CTA は `w-full sm:w-auto` を許可（タップ領域確保）。それ以外の任意高さ指定は禁止。
- 旧 `size="md"` + `radius="xl"` は `size="lg"` + 既定 radius に置換。

### 3.3 状態・アイコン・loading

- **hover**: 色のみ 150ms。translate / scale は付けない（矢印アイコンのみ `group-hover:translate-x-1`）。
- **focus-visible（全コンポーネント共通）**: `outline-none ring-2 ring-ring ring-offset-2 ring-offset-background`。shadcn 既定の `ring-ring/50` や 3px は使わず、3:1 を確実にする。`inverse` のみ `ring-white ring-offset-brand-navy`。
- **disabled**: `disabled:pointer-events-none disabled:opacity-50`。
- **loading**: `disabled` + `aria-busy="true"`、先頭に Tabler `IconLoader2`（16px, `animate-spin motion-reduce:animate-none`, `aria-hidden`）。ラベルは残し、幅が変わらないようにする。
- **アイコン**: アプリ内は Tabler に統一。`@tabler/icons-react` を size `16`（インライン）/ `18`（ボタン・ナビ・icon button）、`20` は使わない、`strokeWidth={1.75}` 固定。装飾は `aria-hidden`、アイコンのみの操作は `aria-label` 必須。shadcn 内部の lucide とフッターのブランドロゴ（`react-icons` の GitHub / Bluesky）は例外。
- 内部リンクボタンは `<Button asChild><Link ...>...</Link></Button>`。矢印は末尾に配置し、`aria-hidden`。

---

## 4. 基本コンポーネント規約

shadcn 標準からの変更はトークン適用・影除去・フォーカス統一・a11y 補強に限定する。

| コンポーネント | 規約 |
| --- | --- |
| **Card** | `rounded-xl border border-border bg-card text-card-foreground shadow-none`。`CardHeader` gap-1.5、`CardContent` p-6（コンパクト用途は p-4）。強い影（旧 `premium-card` 相当）は使わない。 |
| **Input / Textarea** | `h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-none placeholder:text-muted-foreground`。focus は共通リング（offset-1 でもよいが全入力で同一に）。`aria-invalid` 時は `border-destructive` + `ring-destructive`。Textarea は `min-h-24`。 |
| **Select** | Trigger は Input と同高さ `h-9`・同枠・同リング。Content は `rounded-lg border bg-popover shadow-md`。 |
| **Checkbox / Switch** | shadcn 標準。checked は `primary`。未チェック枠は `border-input`。ラベルは `text-sm` でクリック可能にし、フォーカスリングは共通。 |
| **Badge** | `inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium`。高さ 20–24px 目安（旧 34px 固定は廃止）。variant は `default` / `secondary` / `outline` / `destructive` + `success` / `warning`（subtle トークン）+ `on-brand`（`border-brand-gold/60 bg-transparent text-brand-gold`。**紺のパスポートモチーフ面専用**、`#f3d27a` on `#193963` = 7.9:1 で AA。`ExtensionSection` の「パソコン向け」で使用）。カテゴリの多色割り当て禁止。 |
| **Alert** | `grid grid-cols-[auto_1fr] gap-3 rounded-lg border p-4 text-sm`。アイコン 16px Tabler。`AlertTitle` は `text-sm font-semibold`、`AlertDescription` は `text-sm leading-relaxed`。variant は default（primary tint）/ destructive / success / warning。 |
| **Table** | shadcn 標準。ヘッダーは `text-xs font-medium text-muted-foreground`（大文字化しない）、行 hover は `bg-muted/50`、罫線は `border-border`、数値列は右寄せ。横スクロールはラッパーで処理。影なし。 |
| **Tabs** | `TabsList` は `bg-muted p-1 rounded-lg`、Trigger は `h-8 text-sm font-medium`。アクティブは `bg-background text-foreground shadow-none`（面の切替と weight で表現）。モバイルでは横スクロールまたは等幅。 |
| **Accordion** | 罫線ベース（`border-b border-border` の Item、外側カードにしない）。Trigger は `text-base font-medium py-4 hover:no-underline` を基本（FAQ では `font-medium`）。回答は `text-sm text-muted-foreground leading-[1.7]`。Chevron は Tabler `IconChevronDown` 16px / 1.75、開閉で回転。Radix の aria-expanded をそのまま利用。 |
| **Dialog** | `rounded-xl border bg-background p-6 shadow-lg`、overlay は `bg-black/50`（dark は `bg-black/60`）。タイトルは `text-lg font-semibold`。 |
| **Sheet** | 右パネル `w-[300px] sm:max-w-sm border-l bg-background shadow-lg`、overlay は Dialog と同一。ヘッダーは `border-b border-border p-4`、タイトルは `text-base font-semibold`。フォーカストラップ・Escape・scroll lock は Radix に委譲。 |
| **DropdownMenu / Popover** | `rounded-lg border border-border bg-popover p-1 shadow-md text-popover-foreground`。Item は `text-sm rounded-sm px-2 py-1.5 focus:bg-accent`。destructive item は `text-destructive focus:bg-destructive/10 focus:text-destructive`。 |
| **Tooltip** | `bg-primary text-primary-foreground text-xs rounded-md px-2 py-1 shadow-md`。キーボードでも開けるよう Radix 標準挙動を維持。 |
| **Skeleton** | `bg-accent rounded-md animate-pulse motion-reduce:animate-none`。 |
| **Separator** | `border-border` の 1px のみ。影・太線なし。 |

---

## 5. レイアウト・スペーシング・モーション

- **4px グリッド**: Tailwind の `1 = 4px` 単位のみ使用。標準値は `1,2,3,4,5,6,8,10,12,16,20`（4/8/12/16/20/24/32/40/48/64/80px）。`13px`, `18px`, `30px` 等の任意値は禁止（タイポの clamp とイラスト寸法は例外）。
- **コンテナ**: 標準 `mx-auto w-full max-w-6xl px-4 sm:px-6`、狭幅セクション `max-w-3xl`。ヘッダー・フッターも同じ最大幅に揃える。
- **セクション律速**: モバイル `py-12`（48px）/ デスクトップ `md:py-20`（80px）、セクション間 `gap-12 md:gap-20`。旧 `clamp(48px, 6vw, 80px)` はこの2段に置換。
- **Radius**: 単一 `--radius: 0.625rem` の派生のみ。コントロール = `rounded-md`（8px）、カード・コンテナ・Dialog = `rounded-xl`（14px）、メニュー/ポップオーバー = `rounded-lg`（10px）。`rounded-[18px]` 等の任意値は禁止。
- **影**: 基本は `border-border` で表現し、`shadow-none` を既定とする。影は Dialog / Sheet / Dropdown / Popover / Tooltip の浮遊要素のみ（`shadow-md`〜`shadow-lg`）。カード・ボタン・入力・steps の外側影は廃止。
- **フォーカスリング**: 全インタラクティブ要素で `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background`。Mantine 側の固有 outline を残さない。インラインリンクは `rounded-sm` を併用。
- **アイコン**: 上述の 16/18px・`strokeWidth={1.75}` を統一。アイコンコンテナ（丸背景等）は `h-9 w-9 rounded-md` に揃える。
- **モーション**:
  - micro（色・opacity）: `transition-colors duration-150`。
  - overlay: shadcn/Radix 既定の 200ms 前後。
  - 矢印: `translate-x-1`（4px）のみ、`motion-reduce:transition-none`。
  - 旧 Drawer リンクの `translateX(4px)` hover や `transition: all` は廃止。
  - `ScrollReveal` の 540–720ms 演出は維持し、`prefers-reduced-motion: reduce` と `@media print` の無効化を必ず維持。`motion-reduce:` を併記。

### 5.1 preflight 無効下の base リセット

現行 `globals.css` の `@layer base` に追加済みの最小リセットを明文化する（preflight 有効化までは UA 既定スタイルが漏れるため必須）。

- `a { color: inherit; text-decoration: inherit; }` — UA 既定下線の除去（`hover:underline` 等の utility は維持、Mantine は unlayered が優先）。
- `h1, h2, h3, h4, h5, h6, p, figure, blockquote, dl, dd { margin: 0; }` — 見出し・段落の UA マージン除去。
- `ol, ul, menu { list-style: none; margin: 0; padding: 0; }` — リストマーカー・左 padding 除去（Steps の番号跨ぎ対策）。
- `[data-slot]` スコープのリセット（`box-sizing` / `border` / `margin` / `padding`）と、**`button[data-slot]`・`[data-slot] button` すべて**に対する `appearance` / 背景透明 / `border: 0`（`asChild` トリガーで `data-slot` が `"button"` 以外になるため必須）、`input` / `textarea` / `select` の `font` / `color` / `background` 継承。
- **教訓**: preflight 無効の間は UA 既定スタイルが漏れる（下線、リストの数字がセパレーターを突き抜ける、Accordion trigger や asChild ボタンの灰色背景、h1/h2/p の余計なマージン）。**コードだけでなく実ブラウザの computed style を確認する**。

---

## 6. 共存中のテーマ方針

- **自前の軽量 `ThemeProvider`（Context）**: next-themes は locale 切替時のクライアント再描画で `<script>` を出力し、Next.js の「Encountered a script tag while rendering React component」警告が出るため、**自前の軽量 `ThemeProvider`（Context）に置き換え、next-themes 依存は削除**する。
  - localStorage キーは `theme`（`'light' | 'dark' | 'system'`、既定は `system`）。旧 `mantine-color-scheme-value` は読み書きしない。
  - `<html>` に `light` / `dark` クラスを付与し、`style.colorScheme` を同期する。
  - `prefers-color-scheme` の変更に追従し、`storage` イベントでタブ間同期する。
  - 初回は hydration mismatch を避けるため `useEffect` で初期化する。
- **初期テーマ適用スクリプト**: サーバー layout の `<head>` に nonce 付きで直接出力する（`src/lib/theme-script.ts` の `THEME_INIT_SCRIPT`）。**クライアントコンポーネント内に `<script>` を描画しない**。
- **`color-scheme` 維持**: `globals.css` に `:root.dark { color-scheme: dark; }` を追加（必要なら `:root { color-scheme: light; }` も明示）。既存 CSS Modules の `light-dark()` が `.dark` と連動して切り替わる。
- **Mantine 同期**: `layout.tsx` で `mantine-color-scheme` cookie を読んで SSR 時点の `colorScheme` / `MantineScript` に渡す。`ThemeSync` が `resolvedTheme` に応じて Mantine の `setColorScheme` と cookie を更新する（`ready` 前は実行しない / ref パターン）。`document.documentElement` の `data-mantine-color-scheme` が残存 Mantine ページと同期される。
- **ダークモードのリロード時フラッシュ防止**: `<html data-mantine-color-scheme>` と本文背景・パスポート背景が初回フレームから dark であること（`mantine-color-scheme` cookie と Mantine SSR を一致させる）。ファーストビジット（cookie なし）の system theme は初回のみ light→dark の可能性を許容する（次回以降は cookie で一致）。
- **テーマ切替**: Header は `ThemeProvider` のトグルで `light` / `dark` を切り替える（アイコンは §7.2）。
- **preflight 無効下の注意**: 共存中は preflight 無効のため、shadcn 部品が依存する `box-sizing` / `border-style` と UA 既定スタイルが漏れる。§5.1 の base リセットを `globals.css` に維持し、Mantine へ影響させない。

---

## 7. トップページ + Header + Footer のパイロット設計

共通: i18n キー（`Home` / `Nav`）、`hasHandles` 分岐、リンク先、`aria-labelledby` / `id`、`ScrollReveal`、`<ol>` 構造は完全維持。Mantine import を全廃し、`Button` / `Accordion` / `Sheet` / `DropdownMenu` / `Separator` に置換。

### 7.1 トップページ（`page.tsx` + `home.module.css`）

| 領域 | Before | After（shadcn 標準） |
| --- | --- | --- |
| Hero | `Box.lp-hero`、`Container lg`、`SimpleGrid`、`Title order1 lp-display`、Mantine Button（`radius="xl"`, 枠線・影、金アイコン） | `<section className="bg-background">` + `div.max-w-6xl.mx-auto.px-4.sm:px-6.py-12.md:py-20`。`grid gap-12 md:grid-cols-2 md:items-center`。H1 は `font-heading` + `text-[clamp(1.75rem,4.6vw,3rem)] leading-[1.3] font-bold`、2 フレーズの `inline-block` span は維持。導入文は Lead（`text-lg leading-[1.8] text-muted-foreground text-pretty`）。CTA は `flex flex-col gap-3 sm:flex-row`、主 = `Button size="lg"`（default = brand-navy 固定）、副 = `Button variant="outline" size="lg"`。`.cta` / `.secondaryCta` の枠線・影・padding・色上書きは削除。CTA アイコンは `primary-foreground` 継承（金は使わない）。PassportVisual は移行済み（`--brand-*` トークン使用）。 |
| Steps | クリーム背景カード、外側影、dashed 区切り、3色・3形状のスタンプ | **番号ルート**（カード・divide・STEP スタンプは廃止）。左揃え見出し H2 は `m-0 mb-6 md:mb-8 md:text-[1.75rem]`。`<ol role="list">` に `list-none m-0 p-0` + `styles.steps`（reveal 用）。各 li は `relative grid grid-cols-[3rem_minmax(0,1fr)] gap-4 md:grid-cols-1`。番号は `size-12 rounded-lg bg-primary font-mono text-xl font-semibold tabular-nums text-primary-foreground` で `01`〜`03`（`aria-hidden`）。`::after` コネクタはモバイル縦線 `left-6 top-12 -bottom-6 w-px`、md 以上横線 `left-12 -right-6 top-6 h-px w-auto`、最終 li は非表示、線色 `bg-primary/35`。本文 h3 は `m-0 text-lg font-semibold`、p は `m-0 mt-2 text-sm leading-relaxed text-muted-foreground`。 |
| FAQ | Mantine Accordion、`Anchor` + `.more`、旧 `c="dimmed"` | 2 カラム `grid gap-6 lg:grid-cols-[1fr_2fr]`。左: H2 + `Link`（`inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline`、ArrowRight 16px）。右: shadcn `Accordion type="single" collapsible`、回答 `text-sm text-muted-foreground leading-[1.7]`、Chevron 16px/1.75。`.more` 等の CSS は削除。モバイルは 1 カラム。 |
| `home.module.css` | CTA / secondaryCta / steps 配色 / stamp 色 / FAQ / reveal / closing グラデが混在 | **残す**: `reveal` 系（`data-reveal-state`、stagger、reduced-motion、print）は既存ルールを維持。**置換**: `.cta .arrow` の矢印モーションは TSX の `group-hover:translate-x-1` + `motion-reduce:` に移行。`.content` は `gap-12 md:gap-20` を Tailwind 化。`.steps` / `.faq` / `.secondaryCta` / `.more` の見た目指定は削除し Tailwind + トークンへ。旧 `.stamp` 演出は削除し `.steps li > *` へ整理（reveal / stagger / reduced-motion / print は維持）。**整理**: closing の `#e7f5ff` / `#162637` ハードコードは廃止し、`border-t border-border bg-gradient-to-b from-background to-primary/5` のトークン由来の淡いグラデに置換。Hero は背景装飾を置かず `bg-background` のフラットに統一。`.lp-hero` / `.lp-display` の globals 側定義は `--mantine-*` 参照を除去してトークン化（または該当クラスを廃止してユーティリティ化）。 |
| Closing | `Box.closing` + `Container sm` + 中央寄せ | `<section className="border-t border-border bg-gradient-to-b from-background to-primary/5">`、内側 `max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center`。H2 は `font-heading text-2xl font-bold mb-8`。CTA 群は `flex flex-col items-center gap-3 sm:flex-row sm:justify-center`、ボタンは `w-full sm:w-auto`（主 CTA は default = brand-navy 固定）。 |
| ExtensionSection | Mantine 実装の可能性あり | **パスポート罫線パネル**として移行済み。無地の `bg-brand-navy` パネル + `ExtensionSection.module.css` の `.panel` で `repeating-radial-gradient(circle at 85% 20%, rgb(255 255 255 / 0.05) 0 1px, transparent 1px 10px)` の地紋（旧デザイン由来）。左アクセントバー・角丸アイコンタイル・ガラス・グロー・グラデ・透かし・無意味なアイコンは禁止（AI っぽい既製パターン）。「シンプルすぎる」を避け、元のバナー感（地紋 + gold バッジ + 余白 + 見出しスケール）で存在感を出す。構造: `rounded-xl p-6 sm:p-8 md:p-10`、`md:grid-cols-[minmax(0,1fr)_auto] md:gap-10`、見出し `font-heading text-2xl md:text-[1.75rem] leading-[1.4] font-bold text-white` + `Badge variant="on-brand"`（見出し横、`translate-y-[1.5px]` の光学的補正）、本文 `max-w-xl text-sm md:text-base text-white/85`、ボタン `Button variant="inverse" size="lg"`。直接子2つ（コンテンツ div / ボタン div）を維持（`#extension > :nth-child(1|2)` reveal 用）。 |

共通道具:
- `Container` → `mx-auto w-full max-w-6xl px-4 sm:px-6`
- `Stack gap="md"` → `flex flex-col gap-4`、`Group gap="sm"` → `flex flex-wrap items-center gap-3`
- `Title order={1|2}` → `h1` / `h2`、`order={3} size="h4"` → `h3`
- `Text size="sm"` → `p.text-sm`、`Text c="dimmed"` → `text-muted-foreground`
- `Anchor` → `Link`（next-intl）+ `text-primary`（または `text-brand-ink`）。装飾なしの `hover:underline`。

### 7.2 Header

- **シェル**: `<header className="border-b border-border bg-background">`、内側 `mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6`（56px 維持、4px グリッド）。`Header.module.css` の色・radius・影・`!important` 上書きは廃止し、原則 Tailwind へ移行（モジュールは不要なら削除）。
- **ロゴ**: `Link href="/" prefetch={false}`、BrandIcon 24px + ワードマークは `<span className="text-lg font-bold leading-none">`（`Title order={3}` をやめ見出し階層を汚さない）。色は `text-foreground`。
- **デスクトップナビ（`hidden md:flex`）**: 各リンクは `inline-flex h-9 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground`。アクティブは `bg-primary/10 text-primary`（filled navy ピルを廃止し shadcn 標準の tint へ）。`aria-current={isActive ? 'page' : undefined}` を追加。`contentOnly` の locale 切替ロジック、`prefetch={false}`、`data-active` は維持。リンク間 `gap-1`。
- **右側操作**: `Button variant="ghost" size="icon"` を 2 つ（テーマ・言語）+ モバイル用 `IconMenu`。
  - テーマ: `ThemeProvider` のトグルで切り替え。Tabler `IconSun`（`hidden size-[18px] dark:block`）と `IconMoon`（`size-[18px] dark:hidden`）を SSR から両方描画して CSS で出し分け（`mounted` プレースホルダーは廃止）。`aria-label={tNav('toggle_color_scheme')}` は維持。トグル時は `resolvedTheme` 未確定なら DOM の `.dark` クラスへフォールバック。旧 `ActionIcon variant="light" color="gray" radius="md"` の見た目は不使用。
  - 言語: Mantine `Menu` → shadcn `DropdownMenu`。Trigger は ghost icon button、`aria-label={tNav('change_language')}`、Tabler `IconLanguage` 18px。`DropDownMenuContent align="end" className="w-40"`、ラベルは `DropdownMenuLabel`（既存の言語別文言 ternary を維持）、項目は `DropdownMenuRadioGroup` + `DropdownMenuRadioItem`（6 言語、値選択で既存 `handleLocaleChange` を呼ぶ）。アクティブ表現は Radix のチェック + `font-medium`（`fw={700}` の直書きを廃止）。`handleLocaleChange` の `contentOnlyPaths` / locale フォールバック / クエリ引き継ぎは不変。
- **モバイル（`md:hidden`）**: テーマ・言語アイコンボタン + `Sheet`（Mantine `Drawer` + `useDisclosure` を置換）。
  - 開閉はローカル `useState`（共同 hook ができていればそれを利用）。
  - `SheetTrigger asChild` は ghost icon button、`IconMenu` 18px、`aria-label={tNav('toggle_navigation')}`、`aria-expanded` は Radix の state で担保。
  - `SheetContent side="right" className="w-[300px] p-0 sm:max-w-sm"`。`SheetHeader className="border-b border-border p-4"`、`SheetTitle` は `t('title')`（`text-base font-semibold`）。Radix Dialog 用に `SheetDescription` が必要なら `sr-only` で最小限用意し、新規 i18n 文言は追加しない。
  - 本文: `flex h-[calc(100dvh-56px)] flex-col justify-between gap-6 overflow-y-auto p-4`。リンクは `flex items-center gap-3 rounded-md p-3 transition-colors hover:bg-accent`、アクティブ `bg-primary/10 text-primary`。アイコン枠は `flex h-9 w-9 items-center justify-center rounded-md bg-muted text-muted-foreground`、アクティブ時 `bg-primary/15 text-primary`（**gold を使わない**）。ラベル `text-sm font-semibold`（アクティブ時 `text-primary`）、説明 `text-xs text-muted-foreground`（旧 11px を caption 12px に統一）、右端 `IconChevronRight` 16px。hover の translateX アニメーションは廃止。クリックで `close`。
  - フッター: `border-t border-border pt-4`、中央に BrandIcon 18px + `atpassport`（`text-xs font-semibold text-muted-foreground`）、その下に `© {year} atpassport`（`text-xs text-muted-foreground`、旧 10px を廃止）。
  - オーバーレイは shadcn 標準 `bg-black/50`（`blur` は付けない）。閉じるボタンの `aria-label` は既存 i18n キーに閉じる系がなければ新規文言追加を避け、実装時に既存キーを確認のうえ最小限で対応（i18n 変更が避けられない場合はユーザー確認）。

### 7.3 Footer

- `<footer className="mt-auto border-t border-border">`（`marginTop: 'auto'` のレイアウト挙動を維持）。
- 内側 `mx-auto flex max-w-6xl flex-col items-center gap-4 px-4 py-8 sm:px-6`。
- リンク行: `flex flex-wrap items-center justify-center gap-x-4 gap-y-2`。各リンクは `inline-flex min-h-6 items-center text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline underline-offset-4`。
  - `terms` / `privacy`: `Link` + `locale={contentLocale}` 維持。
  - `extension`: `Link href={{ pathname: '/', hash: 'extension' }}` 維持。
  - `developers`: OAuth のため **通常の `<a href={`/${locale}/developers/verify`}>` を維持**（クライアント遷移させない）。
- ソーシャル: GitHub / Bluesky は `target="_blank" rel="noopener noreferrer"`、`aria-label` 維持。タップ領域確保のため `inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground`、アイコンは従来の `react-icons` 16px（`translateY(-2px)` のインライン調整は削除）。行内 gap は `gap-1`。
- `v{version}` と `Developed by usounds.work` は `text-xs text-muted-foreground`。Mantine `Divider` / `Stack` / `Group` / `Anchor` / `Text` import を全廃。

---

## 8. 受け入れ条件 / デザインレビューチェックリスト

### トークン・テーマ
- [ ] `globals.css` に light/dark の全トークンと `@theme inline` マッピングがあり、値が本書と一致する。
- [ ] `:root.dark { color-scheme: dark; }` と `@custom-variant dark` があり、既存 CSS の `light-dark()` が `.dark` で切り替わる。
- [ ] light: primary/白 11.6:1、muted-foreground 5.3:1 以上、destructive/白 4.8:1、input 枠 3.2:1、ring 3:1 以上。dark: `#081a30` on primary 7.3:1、muted-foreground 5.7:1 以上、input 4:1、ring 3:1 以上。
- [ ] gold はパスポートモチーフ面（PassportVisual / PassportBook / ExtensionSection の `on-brand` Badge）のみ。ヘッダー・CTA・リンク・通常バッジ・Alert に gold がない（STEP スタンプは廃止）。
- [ ] `--at-gold` が削除され、パイロット対象ファイルにアドホックな gold/cream 値がない。`--brand-gold-ink` は light `#8d6a24` のみ。
- [ ] クリーム背景の steps / secondary CTA が `bg-card` / `bg-background` になっている。

### タイポグラフィ
- [ ] H1 / H2 のみ `font-heading` + `font-bold`、H3 以下は Geist で、本文・FAQ 回答に `font-bold` がない。
- [ ] 旧 10px / 11px テキストが caption 12px 以上に統一されている。
- [ ] `tracking-tight` を日本語見出しに使っていない。CTA の旧 letter-spacing が残っていない。

### ボタン
- [ ] パイロット内のボタンがすべて `Button` の variant / size で構成され、画面固有の色・枠線・影・radius・padding 上書きがない（`home.module.css` に `.cta` / `.secondaryCta` の見た目定義がない）。
- [ ] default は light/dark とも `#193963`（`bg-brand-navy`）で白文字、`inverse` は白地 + `#193963` 文字。影・枠線なし、`rounded-md`、`h-9` / `h-10` の統一。`radius="xl"` の名残がない。
- [ ] アイコンボタンに `aria-label` があり、アイコンは Tabler 16/18px・strokeWidth 1.75 に統一（例外は Footer ブランドロゴと shadcn 内部 lucide のみ）。
- [ ] 全インタラクティブ要素で同一の focus-visible リング（2px ring + offset-2）。キーボードで CTA・ナビ・言語メニュー・テーマ切替・Sheet・Accordion が操作できる。
- [ ] loading 状態を使う既存操作でスラム幅変化がなく `aria-busy` が付く（該当箇所がある場合）。

### トップページ
- [ ] `Home` の全 i18n キー、`hasHandles` 分岐（`/handles` / `/handles?register=1`、Plus / ArrowRight の出し分け）、`/directory` リンク、`aboutLocale` フォールバックが維持されている。
- [ ] `aria-labelledby`（`home-steps`, `home-faq`, `home-cta`）と対応する見出し id、`<ol>` のステップ構造が維持されている。
- [ ] 375px / 768px / 1280px で崩れがなく、steps は 1→3 カラム、FAQ は 1→2 カラムになる。CTA はモバイルで扱いやすい全幅。
- [ ] Steps は番号ルート（`<ol role="list">`、`01`〜`03` 番号は `aria-hidden`、カード・divide・STEP スタンプなし）で、コネクタがモバイル縦線 / md 以上横線、最終非表示になっている。
- [ ] `ScrollReveal` の stagger が機能し、`prefers-reduced-motion: reduce` と print で全要素が表示される。
- [ ] closing はトークン由来の淡いグラデ + border-t。ハードコード色がない。

### Header / Footer
- [ ] デスクトップで全ナビが 56px ヘッダー内に収まり、アクティブが `bg-primary/10 text-primary`、`aria-current="page"` が付く。
- [ ] テーマ切替で `<html>` の `.dark` と `data-mantine-color-scheme` が同時に切り替わり、残存 Mantine ページの見た目も追従する。旧 `mantine-color-scheme-value` に依存していない。リロード後も `ThemeProvider` の `theme` キーから復元される。
- [ ] 言語メニューが 6 言語すべて選択でき、`contentOnlyPaths` で非対応 locale のとき `/` にフォールバックする。クエリ引き継ぎが維持されている。
- [ ] モバイル Sheet はフォーカストラップ・Escape・オーバーレイクリック・リンククリックで閉じ、`SheetTitle` と各リンクの説明が表示される。
- [ ] Footer の外部リンク（GitHub / Bluesky）に `rel="noopener noreferrer"` と `aria-label`、developers リンクは通常アンカー（フルリロード）のまま。
- [ ] パイロット対象ファイルに `@mantine/*` import と `--mantine-*` 参照が残っていない（ExtensionSection / PassportVisual は移行済み、未移行コンポーネントは対象外として明記）。
- [ ] 通知・hooks・既存テストの破綻箇所が実装フェーズで洗い出されている。E2E は承認前は未実施と報告する。

### 実ブラウザ確認（preflight 無効・UA 既定スタイル）

light / dark、375 / 768 / 1280 の実ブラウザで以下を確認する。

- [ ] リンク・ボタンの下線なし（`hover:underline` は出る）。
- [ ] `<ol>` の UA マーカー・左 padding なし。Steps の番号ノードがセパレーター/枠からはみ出さず、コネクタが縦横正しく表示される。
- [ ] Accordion trigger・`asChild` トリガー（言語・Sheet）の背景が透明（灰色の UA ボタン背景なし）。FAQ trigger が枠線上自然。
- [ ] `h1` / `h2` / `p` の UA マージンが 0、余白が 4px グリッド。
- [ ] Header テーマアイコンが初期表示から表示される（light = Moon / dark = Sun の片方のみ表示）。
- [ ] ダークリロードの初回フレームから `data-mantine-color-scheme="dark"`・パスポート背景 dark（ライトフレームなし）。
- [ ] 言語切替後にコンソールへ `Encountered a script tag while rendering React component` が出ない。
- [ ] ExtensionSection の地紋・`on-brand` Badge・`inverse` ボタンが表示され、見出しとバッジのインク中心が揃っている（差 ~0px）。
- [ ] ボタン default が light/dark とも `#193963`、`inverse` が白地 + `#193963`。

> 「コードと設計仕様の照合だけでは UA 既定スタイル漏れ等の視覚不具合を見逃す。スクリーンショット / 実ブラウザ計測をレビューに含める」こと。

### デザインレビュー観点（実装後）
- ボタンの質感（高さ・radius・枠線・影・weight）が見た目上すべての画面同位置で一致しているか。
- 「shadcn 標準ルック」から外れる独自装飾（不要なグラデ・強い影・多色・pill ボタン）が残っていないか。
- 情報の優先順位が H1 → 導入 → CTA → steps → FAQ → closing で明快か。余白が 4px グリッドに乗り、窮屈・間延びがないか。
- light / dark の両方で視覚階層（背景・card・border・muted）が成立し、コントラスト不足の灰色・金文字がないか。
- モバイルでヘッダー操作・Sheet・CTA・FAQ のタップ領域とフォーカス移動に問題がないか。
- コードと設計仕様の照合に加え、スクリーンショット / 実ブラウザ計測で UA 既定スタイル漏れ・光学アライメントを確認したか。

---

## 9. デザインフィードバックのエッセンス（2026-12-31 追記）

- preflight 無効の間は UA 既定スタイル（下線 / リストマーカー / ボタン背景 / 見出しマージン）を必ず疑い、実ブラウザの computed style で確認する。
- コードレビューのみに頼らず、スクリーンショット・ブラウザ実測で視覚品質を確認する。
- 「シンプルすぎる（のっぺり）」と「AI っぽい（左バー・アイコンタイル・ガラス・グロー・無意味なアイコン）」の両方を避け、ブランド（passport navy / 地紋 / gold 箔）を軸にキャッチーさを出す。
- 元デザインの良い要素（地紋・gold バッジ・余白・バナー感）は積極的に継承する。
- ボタン色はテーマでぶれない固定トークンを使う（default = brand-navy、inverse = white × brand-navy）。
- 光学アライメントは計測して合わせる（見出しと Badge のインク中心など）。
- クライアントコンポーネント内に `<script>` を出さない（Next.js 警告・locale 切替での再描画対策。テーマ初期化はサーバー head + nonce）。
- UI 変更は ui-designer 設計 → ui-implementer 実装 → ui-designer レビュー → ユーザーの画面確認（承認後に E2E）の順を守る。
- 判断に迷う見た目は expert 等に相談し、複数案から選択する。
