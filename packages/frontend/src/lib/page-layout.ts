/** 全ページ共通の横幅・左右パディング（Header / Footer / Home 基準: 外枠 1152px, 内側 1104px）。 */
export const PAGE_CONTAINER_BASE = 'box-border mx-auto w-full max-w-6xl px-4 sm:px-6';

/** 標準縦余白（StaticArticle / PassportPage / Example / MockPDS）。 */
export const PAGE_CONTAINER_DEFAULT = `${PAGE_CONTAINER_BASE} py-12 md:py-20`;

/** ツール・一覧系ページの縦余白（Directory / Directory Detail / Developer Portal）。 */
export const PAGE_CONTAINER_COMPACT = `${PAGE_CONTAINER_BASE} py-8 sm:py-14`;

/** 単一カラムの集中カード幅（Authentication / PassportPage / Example）。 */
export const PAGE_FOCUSED_CARD = 'mx-auto w-full max-w-xl';

/** 単一カラム長文プローズ幅（StaticArticle の TOC なし記事: Privacy / Terms）。 */
export const PAGE_PROSE_CARD = 'mx-auto w-full max-w-3xl';
