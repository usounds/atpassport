import { Group, Title, Text, Button, Badge } from '@mantine/core';
import { getTranslations } from 'next-intl/server';
import { FaChrome, FaFirefoxBrowser } from 'react-icons/fa6';
import styles from './ExtensionSection.module.css';

const CHROME_URL = 'https://chrome.google.com/webstore/detail/ollhnghmplgpoebaceomdaigpkihpfkn';
const FIREFOX_URL = 'https://addons.mozilla.org/firefox/addon/atpassport/';

// Anchor target for the "Extension" header link (/#extension)
export const EXTENSION_SECTION_ID = 'extension';

export async function ExtensionSection() {
  const t = await getTranslations('Home');

  return (
    <section id={EXTENSION_SECTION_ID} className={styles.extension}>
      <div>
        <Group gap="sm">
          <Title order={2} className="lp-display">{t('extension_title')}</Title>
          <Badge variant="outline" color="#f3d27a" radius="sm">{t('extension_desktop')}</Badge>
        </Group>
        <Text size="sm" mt="sm" lh={1.8}>{t('extension_text')}</Text>
      </div>
      <Group grow gap="sm">
        {[
          { name: 'Chrome', href: CHROME_URL, Icon: FaChrome },
          { name: 'Firefox', href: FIREFOX_URL, Icon: FaFirefoxBrowser },
        ].map(({ name, href, Icon }) => (
          <Button
            key={name}
            component="a"
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            variant="white"
            color="#1d3f72"
            radius="xl"
            h={44}
            px="xs"
            leftSection={<Icon size={18} aria-hidden />}
          >
            {name}
          </Button>
        ))}
      </Group>
    </section>
  );
}
