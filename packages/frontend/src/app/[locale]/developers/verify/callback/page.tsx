import { CallbackHandler } from './CallbackHandler';

export default async function CallbackPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  return <CallbackHandler locale={locale} />;
}
