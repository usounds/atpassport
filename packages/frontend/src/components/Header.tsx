'use client';

import { useState } from 'react';
import { useTranslations, useLocale } from 'next-intl';
import { useTheme } from '@/providers/ThemeProvider';
import { useSearchParams } from 'next/navigation';
import {
  IconChevronRight,
  IconCode,
  IconInfoCircle,
  IconLanguage,
  IconLayoutGrid,
  IconList,
  IconMenu,
  IconMoon,
  IconSun,
  IconX,
} from '@tabler/icons-react';
import { cn } from 'cn';
import { BrandIcon } from './BrandIcon';
import { Link, usePathname, useRouter } from '@/i18n/routing';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background';

const links: {
  link: string;
  labelKey: 'handles' | 'about' | 'directory' | 'guide';
  descKey: 'handles_desc' | 'about_desc' | 'directory_desc' | 'guide_desc';
  icon: typeof IconList;
  contentOnly?: boolean;
}[] = [
  { link: '/handles', labelKey: 'handles', descKey: 'handles_desc', icon: IconList },
  { link: '/about', labelKey: 'about', descKey: 'about_desc', icon: IconInfoCircle, contentOnly: true },
  { link: '/directory', labelKey: 'directory', descKey: 'directory_desc', icon: IconLayoutGrid },
  { link: '/developers/guide', labelKey: 'guide', descKey: 'guide_desc', icon: IconCode, contentOnly: true },
];

const languages = [
  { value: 'en', label: 'English' },
  { value: 'ja', label: '日本語' },
  { value: 'pt', label: 'Português' },
  { value: 'de', label: 'Deutsch' },
  { value: 'fr', label: 'Français' },
  { value: 'es', label: 'Español' },
];

const contentLocales = ['en', 'ja'];
const contentOnlyPaths = ['/about', '/terms', '/privacy', '/developers/guide'];

function isContentLocale(locale: string) {
  return contentLocales.includes(locale);
}

export function Header() {
  const t = useTranslations('Home');
  const tNav = useTranslations('Nav');
  const tDirectory = useTranslations('Directory');
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locale = useLocale();
  const router = useRouter();
  const [opened, setOpened] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();

  const close = () => setOpened(false);

  const handleLocaleChange = (nextLocale: string) => {
    const params = searchParams.toString();
    const targetPathname =
      contentOnlyPaths.includes(pathname) && !isContentLocale(nextLocale)
        ? '/'
        : pathname;
    const href = params ? `${targetPathname}?${params}` : targetPathname;
    router.replace(href, { locale: nextLocale });
  };

  const toggleColorScheme = () => {
    const currentScheme =
      resolvedTheme === 'light' || resolvedTheme === 'dark'
        ? resolvedTheme
        : document.documentElement.classList.contains('dark')
          ? 'dark'
          : 'light';
    const nextScheme = currentScheme === 'dark' ? 'light' : 'dark';
    setTheme(nextScheme);
    document.cookie = `mantine-color-scheme=${nextScheme}; path=/; max-age=31536000`;
  };

  const colorSchemeToggle = (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={toggleColorScheme}
      aria-label={tNav('toggle_color_scheme')}
      className={cn(focusRing, 'text-foreground transition-colors duration-150')}
    >
      <IconSun
        size={18}
        strokeWidth={1.75}
        className="hidden size-[18px] dark:block"
        aria-hidden="true"
      />
      <IconMoon
        size={18}
        strokeWidth={1.75}
        className="size-[18px] dark:hidden"
        aria-hidden="true"
      />
    </Button>
  );

  const languageLabel =
    locale === 'ja' ? '言語を選択' :
      locale === 'pt' ? 'Selecionar Idioma' :
        locale === 'de' ? 'Sprache wählen' :
          locale === 'fr' ? 'Choisir la langue' :
            locale === 'es' ? 'Seleccionar idioma' :
              'Select Language';

  const languagePicker = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={tNav('change_language')}
          className={cn(focusRing, 'text-foreground transition-colors duration-150')}
        >
          <IconLanguage size={18} strokeWidth={1.75} className="size-[18px]" aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuLabel>{languageLabel}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={locale} onValueChange={handleLocaleChange}>
          {languages.map((language) => (
            <DropdownMenuRadioItem
              key={language.value}
              value={language.value}
              className={cn(
                focusRing,
                locale === language.value && 'font-medium'
              )}
            >
              {language.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const items = links.map((link) => {
    const isActive = pathname === link.link;
    const targetLocale = link.contentOnly && !isContentLocale(locale) ? 'en' : locale;
    return (
      <Link
        key={link.labelKey}
        href={link.link}
        locale={targetLocale}
        prefetch={false}
        className={cn(
          'inline-flex h-9 items-center rounded-md px-3 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground',
          focusRing,
          isActive && 'bg-primary/10 text-primary hover:bg-primary/10 hover:text-primary'
        )}
        onClick={close}
        aria-current={isActive ? 'page' : undefined}
        data-active={isActive || undefined}
      >
        {tNav(link.labelKey)}
      </Link>
    );
  });

  const sheetItems = links.map((link) => {
    const isActive = pathname === link.link;
    const targetLocale = link.contentOnly && !isContentLocale(locale) ? 'en' : locale;
    const Icon = link.icon;

    return (
      <Link
        key={link.labelKey}
        href={link.link}
        locale={targetLocale}
        prefetch={false}
        className={cn(
          'flex items-center gap-3 rounded-md p-3 transition-colors duration-150 hover:bg-accent',
          focusRing,
          isActive && 'bg-primary/10 text-primary'
        )}
        onClick={close}
        aria-current={isActive ? 'page' : undefined}
        data-active={isActive || undefined}
      >
        <span
          className={cn(
            'flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground',
            isActive && 'bg-primary/15 text-primary'
          )}
        >
          <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className={cn('text-sm font-semibold', isActive && 'text-primary')}>
            {tNav(link.labelKey)}
          </span>
          <span className="text-xs text-muted-foreground">{tNav(link.descKey)}</span>
        </span>
        <IconChevronRight
          size={16}
          strokeWidth={1.75}
          className="shrink-0 text-muted-foreground"
          aria-hidden="true"
        />
      </Link>
    );
  });

  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          prefetch={false}
          className={cn('flex items-center gap-2 rounded-sm text-foreground', focusRing)}
        >
          <BrandIcon size={24} />
          <span className="text-lg font-bold leading-none">{t('title')}</span>
        </Link>

        <div className="flex items-center gap-4">
          <nav className="hidden items-center gap-1 md:flex">
            {items}
          </nav>
          <div className="flex items-center gap-1">
            {colorSchemeToggle}
            {languagePicker}
            <Sheet open={opened} onOpenChange={setOpened}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={tNav('toggle_navigation')}
                  className={cn(focusRing, 'text-foreground transition-colors duration-150 md:hidden')}
                >
                  <IconMenu size={18} strokeWidth={1.75} className="size-[18px]" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent
                side="right"
                showCloseButton={false}
                className="w-[300px] gap-0 p-0 sm:max-w-sm"
              >
                <SheetHeader className="border-b border-border p-4">
                  <SheetTitle className="text-base font-semibold">{t('title')}</SheetTitle>
                  <SheetDescription className="sr-only">{t('title')}</SheetDescription>
                </SheetHeader>
                <SheetClose asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={tDirectory('filter_close')}
                    className={cn(
                      focusRing,
                      'absolute top-2.5 right-2 text-foreground transition-colors duration-150'
                    )}
                  >
                    <IconX size={18} strokeWidth={1.75} className="size-[18px]" aria-hidden="true" />
                  </Button>
                </SheetClose>
                <div className="flex h-[calc(100dvh-56px)] flex-col justify-between gap-6 overflow-y-auto p-4">
                  <nav className="flex flex-col gap-1">
                    {sheetItems}
                  </nav>
                  <div className="border-t border-border pt-4">
                    <div className="flex flex-col items-center gap-1">
                      <div className="flex items-center gap-2">
                        <BrandIcon size={18} />
                        <span className="text-xs font-semibold text-muted-foreground">
                          atpassport
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        © {new Date().getFullYear()} atpassport
                      </span>
                    </div>
                  </div>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </div>
    </header>
  );
}
