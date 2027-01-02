import { createLegalPage, generateStaticContentParams } from '@/lib/static-page';

const descriptions: Record<string, string> = {
  en: 'Terms of service for using atpassport handle management, authentication assistance, sharing, and developer verification features.',
  ja: 'atpassport のハンドル管理、認証補助、共有、開発者向けドメイン確認機能に関する利用規約です。',
};

const page = createLegalPage({
  slug: 'terms',
  path: '/terms',
  descriptions,
});

export const generateStaticParams = generateStaticContentParams;

export const dynamicParams = false;

export const generateMetadata = page.generateMetadata;

export default page.Page;
