import { createLegalPage, generateStaticContentParams } from '@/lib/static-page';

const descriptions: Record<string, string> = {
  en: 'Privacy policy explaining what atpassport stores, how handle data is used, and how authentication-related information is protected.',
  ja: 'atpassport が保存する情報、ハンドル情報の利用方法、認証関連情報の保護について説明するプライバシーポリシーです。',
};

const page = createLegalPage({
  slug: 'privacy',
  path: '/privacy',
  descriptions,
});

export const generateStaticParams = generateStaticContentParams;

export const dynamicParams = false;

export const generateMetadata = page.generateMetadata;

export default page.Page;
