import { Paper, Stack, Group, Title, Text, Button, Badge } from '@mantine/core';
import { getTranslations } from 'next-intl/server';
import { FaChrome, FaFirefoxBrowser } from 'react-icons/fa6';
import { Puzzle } from 'lucide-react';

const CHROME_URL = 'https://chrome.google.com/webstore/detail/ollhnghmplgpoebaceomdaigpkihpfkn';
const FIREFOX_URL = 'https://addons.mozilla.org/firefox/addon/atpassport/';

// Anchor target for the "Extension" header link (/#extension)
export const EXTENSION_SECTION_ID = 'extension';

export async function ExtensionSection() {
  const t = await getTranslations('Home');

  return (
    <Paper
      id={EXTENSION_SECTION_ID}
      p="md"
      radius="lg"
      className="premium-card"
      style={{ scrollMarginTop: 80 }}
    >
      <Stack gap="sm">
        <Stack gap={2}>
          <Group gap="xs">
            <Puzzle size={20} color="var(--mantine-color-blue-6)" aria-hidden />
            <Title order={2} size="h5" fw={700}>{t('extension_title')}</Title>
            {/* The extensions only run in desktop browsers */}
            <Badge variant="light" color="gray" size="sm" radius="sm">{t('extension_desktop')}</Badge>
          </Group>
          <Text size="xs" c="dimmed" lh={1.5}>
            {t('extension_text')}
          </Text>
        </Stack>
        <Group grow gap="xs">
          <Button
            component="a"
            href={CHROME_URL}
            target="_blank"
            rel="noopener noreferrer"
            variant="default"
            radius="md"
            leftSection={<FaChrome size={16} aria-hidden />}
          >
            Chrome
          </Button>
          <Button
            component="a"
            href={FIREFOX_URL}
            target="_blank"
            rel="noopener noreferrer"
            variant="default"
            radius="md"
            leftSection={<FaFirefoxBrowser size={16} aria-hidden />}
          >
            Firefox
          </Button>
        </Group>
      </Stack>
    </Paper>
  );
}
