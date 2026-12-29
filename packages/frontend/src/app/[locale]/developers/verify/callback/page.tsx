import { Container } from '@mantine/core';
import { CallbackHandler } from './CallbackHandler';

export default async function CallbackPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  return (
    <Container size="sm" py="xl">
      <CallbackHandler locale={locale} />
    </Container>
  );
}
