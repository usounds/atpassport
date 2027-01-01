import { getTranslations } from 'next-intl/server';
import { FaChrome, FaFirefoxBrowser } from 'react-icons/fa6';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import styles from './ExtensionSection.module.css';

const CHROME_URL = 'https://chrome.google.com/webstore/detail/ollhnghmplgpoebaceomdaigpkihpfkn';
const FIREFOX_URL = 'https://addons.mozilla.org/firefox/addon/atpassport/';

// Anchor target for the "Extension" footer link (/#extension)
export const EXTENSION_SECTION_ID = 'extension';

export async function ExtensionSection() {
  const t = await getTranslations('Home');

  return (
    <section
      id={EXTENSION_SECTION_ID}
      aria-labelledby="home-extension"
      className={`${styles.panel} grid scroll-mt-20 grid-cols-1 items-center gap-6 rounded-xl p-6 text-white sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] md:gap-10 md:p-10`}
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2
            id="home-extension"
            className="font-heading text-2xl leading-[1.4] font-bold text-white md:text-[1.75rem]"
          >
            {t('extension_title')}
          </h2>
          <Badge variant="on-brand" className="translate-y-[1.5px]">
            {t('extension_desktop')}
          </Badge>
        </div>
        <p className="max-w-xl text-sm leading-[1.8] text-pretty text-white/85 md:text-base md:leading-[1.75]">
          {t('extension_text')}
        </p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row md:flex-col">
        {[
          { name: 'Chrome', href: CHROME_URL, Icon: FaChrome },
          { name: 'Firefox', href: FIREFOX_URL, Icon: FaFirefoxBrowser },
        ].map(({ name, href, Icon }) => (
          <Button
            key={name}
            asChild
            variant="inverse"
            size="lg"
            className="w-full sm:w-auto md:w-40"
          >
            <a href={href} target="_blank" rel="noopener noreferrer">
              <Icon size={18} aria-hidden />
              {name}
            </a>
          </Button>
        ))}
      </div>
    </section>
  );
}
