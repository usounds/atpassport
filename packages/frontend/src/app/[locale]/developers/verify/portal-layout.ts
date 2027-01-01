/**
 * 開発者ポータル（/[locale]/developers/verify）で共有する静的 Tailwind クラス。
 *
 * - 旧 Portal.module.css の共有クラスを Tailwind へ移行したもの。
 * - 行の寸法（*Base）と表示状態（hover / focus / disabled / 選択）を分離している。
 *   スケルトンは *Base だけを使い、hover・focus・disabled のクラスを付けない。
 * - masterDetail の 48rem 境界は旧 `@media (max-width: 48em)` に合わせ、
 *   48rem（768px）以下を一列、48rem 超（769px 以上）を二列にする。
 */

/** ログイン済みアカウント帯（B の実体 / A のスケルトン）。 */
export const portalAccountBar = 'box-border border-y border-border py-3';

/** 一覧＋詳細の 2 ペイン。768px 以下は一列、769px 以上は 16rem + 可変列。 */
export const portalMasterDetail =
  'grid grid-cols-1 items-start gap-5 min-[48.0625rem]:grid-cols-[16rem_minmax(0,1fr)] min-[48.0625rem]:gap-7';

/** サイドバー。一列では下に罫線、二列では inline-end に罫線。 */
export const portalDomainSidebar =
  'flex min-w-0 flex-col gap-1.5 border-b border-border pb-4 min-[48.0625rem]:border-e min-[48.0625rem]:border-b-0 min-[48.0625rem]:pb-0 min-[48.0625rem]:pe-5';

/** ドメインナビ行の寸法・基本リセット（スケルトンでも使用）。 */
export const portalDomainNavItemBase =
  'box-border w-full appearance-none rounded-md border border-transparent bg-transparent px-3 py-2.5 text-left text-inherit [font:inherit]';

/** ドメインナビ行の操作状態（hover / focus-visible / disabled）。 */
export const portalDomainNavItemInteractive =
  'cursor-pointer transition-colors duration-150 hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60';

/** 選択中の共通表現（primary tint＋枠＋文字ウェイト）。 */
const portalNavItemActive =
  'aria-[current=true]:border-primary/30 aria-[current=true]:bg-primary/10 aria-[current=true]:font-semibold aria-[current=page]:border-primary/30 aria-[current=page]:bg-primary/10 aria-[current=page]:font-semibold data-[active]:border-primary/30 data-[active]:bg-primary/10 data-[active]:font-semibold';

/** ドメインナビ行の選択状態。 */
export const portalDomainNavItemActive = portalNavItemActive;

/** ドメインナビ行の完成形（寸法＋操作状態＋選択状態）。 */
export const portalDomainNavItem = `${portalDomainNavItemBase} ${portalDomainNavItemInteractive} ${portalDomainNavItemActive}`;

/** 新規登録ナビ行の寸法・基本リセット（スケルトンでも使用）。 */
export const portalAddNavItemBase =
  'box-border flex w-full appearance-none items-center gap-2 rounded-md border border-dashed border-input bg-transparent px-3 py-2.5 text-left font-sans text-sm font-semibold text-brand-ink';

/** 新規登録ナビ行の操作状態（hover / focus-visible / disabled）。 */
export const portalAddNavItemInteractive =
  'cursor-pointer transition-colors duration-150 hover:bg-accent focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-60';

/** 新規登録ナビ行の選択状態。 */
export const portalAddNavItemActive = portalNavItemActive;

/** 新規登録ナビ行の完成形（寸法＋操作状態＋選択状態）。 */
export const portalAddNavItem = `${portalAddNavItemBase} ${portalAddNavItemInteractive} ${portalAddNavItemActive}`;

/** 詳細ペイン。 */
export const portalDomainDetail = 'flex min-w-0 flex-col gap-6';

/** 詳細ペインの見出し行。 */
export const portalDetailHeader =
  'flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4';

/** 詳細ペイン末尾の操作行。 */
export const portalDetailFooter =
  'flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4';

/** 旧 CSS クラス名をキーにした共有クラス一覧。 */
export const portalLayout = {
  accountBar: portalAccountBar,
  masterDetail: portalMasterDetail,
  domainSidebar: portalDomainSidebar,
  domainNavItem: portalDomainNavItem,
  domainNavItemBase: portalDomainNavItemBase,
  domainNavItemInteractive: portalDomainNavItemInteractive,
  domainNavItemActive: portalDomainNavItemActive,
  addNavItem: portalAddNavItem,
  addNavItemBase: portalAddNavItemBase,
  addNavItemInteractive: portalAddNavItemInteractive,
  addNavItemActive: portalAddNavItemActive,
  domainDetail: portalDomainDetail,
  detailHeader: portalDetailHeader,
  detailFooter: portalDetailFooter,
} as const;

// 旧 CSS クラス名そのままのエイリアス（利用元の import 名に合わせる）。
export const accountBar = portalAccountBar;
export const masterDetail = portalMasterDetail;
export const domainSidebar = portalDomainSidebar;
export const domainNavItem = portalDomainNavItem;
export const domainNavItemBase = portalDomainNavItemBase;
export const domainNavItemInteractive = portalDomainNavItemInteractive;
export const domainNavItemActive = portalDomainNavItemActive;
export const addNavItem = portalAddNavItem;
export const addNavItemBase = portalAddNavItemBase;
export const addNavItemInteractive = portalAddNavItemInteractive;
export const addNavItemActive = portalAddNavItemActive;
export const domainDetail = portalDomainDetail;
export const detailHeader = portalDetailHeader;
export const detailFooter = portalDetailFooter;
