// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/utils';
import { Header } from '../Header';
import { useMantineColorScheme } from '@mantine/core';
import { useRouter } from '@/i18n/routing';
import { useSearchParams } from 'next/navigation';

// Mock routing
const mockUsePathname = vi.fn(() => '/');
vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href, onClick }: React.ComponentProps<'a'>) => (
    <a href={href} onClick={(event) => {
      event.preventDefault();
      onClick?.(event);
    }}>{children}</a>
  ),
  usePathname: () => mockUsePathname(),
  useRouter: vi.fn(() => ({
    replace: vi.fn(),
    push: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    refresh: vi.fn(),
  })),
}));

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useSearchParams: vi.fn(() => new URLSearchParams()),
}));

// Mock mantine core
vi.mock('@mantine/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mantine/core')>();
  return {
    ...actual,
    useMantineColorScheme: vi.fn(() => ({
      colorScheme: 'light',
      setColorScheme: vi.fn(),
    })),
  };
});

// Mock next-intl
const mockUseLocale = vi.fn(() => 'en');
vi.mock('next-intl', async () => {
  const actual = await vi.importActual('next-intl');
  return {
    ...actual,
    useTranslations: (namespace: string) => (key: string) => {
      if (namespace === 'Nav') return key;
      if (key === 'title') return 'atpassport';
      return key;
    },
    useLocale: () => mockUseLocale(),
  };
});

describe('Header', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsePathname.mockReturnValue('/');
    mockUseLocale.mockReturnValue('en');
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as any);
  });

  it('renders logo and navigation links', async () => {
    render(<Header />);
    await waitFor(() => expect(screen.getByText('atpassport')).toBeInTheDocument());
  });

  it('toggles color scheme', async () => {
    const setColorScheme = vi.fn();
    vi.mocked(useMantineColorScheme).mockReturnValue({
      colorScheme: 'light',
      setColorScheme,
      clearColorScheme: vi.fn(),
      toggleColorScheme: vi.fn(),
    });

    render(<Header />);
    const toggleBtns = screen.getAllByLabelText(/toggle_color_scheme/i);
    fireEvent.click(toggleBtns[0]);
    expect(setColorScheme).toHaveBeenCalledWith('dark');
  });

  it('toggles color scheme to light if dark', async () => {
    const setColorScheme = vi.fn();
    vi.mocked(useMantineColorScheme).mockReturnValue({
      colorScheme: 'dark',
      setColorScheme,
      clearColorScheme: vi.fn(),
      toggleColorScheme: vi.fn(),
    });

    render(<Header />);
    const toggleBtns = screen.getAllByLabelText(/toggle_color_scheme/i);
    fireEvent.click(toggleBtns[0]);
    expect(setColorScheme).toHaveBeenCalledWith('light');
  });

  it('handles locale change', async () => {
    const mockReplace = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ replace: mockReplace } as any);

    render(<Header />);
    const langBtns = screen.getAllByLabelText('change_language');
    fireEvent.click(langBtns[0]);

    const jaOption = await screen.findByText('日本語');
    fireEvent.click(jaOption);

    expect(mockReplace).toHaveBeenCalledWith('/', { locale: 'ja' });
  });

  it('handles locale change with searchParams', async () => {
    const mockReplace = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ replace: mockReplace } as any);
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('foo=bar') as any);

    render(<Header />);
    const langBtns = screen.getAllByLabelText('change_language');
    fireEvent.click(langBtns[0]);

    const jaOption = await screen.findByText('日本語');
    fireEvent.click(jaOption);

    expect(mockReplace).toHaveBeenCalledWith('/?foo=bar', { locale: 'ja' });
  });

  it('covers various language labels in menu and clicking them', async () => {
    const languages = [
      { locale: 'pt', label: 'Selecionar Idioma', item: 'Português' },
      { locale: 'de', label: 'Sprache wählen', item: 'Deutsch' },
      { locale: 'fr', label: 'Choisir la langue', item: 'Français' },
      { locale: 'es', label: 'Seleccionar idioma', item: 'Español' },
      { locale: 'en', label: 'Select Language', item: 'English' },
    ];

    const mockReplace = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ replace: mockReplace } as any);

    for (const lang of languages) {
      mockUseLocale.mockReturnValue(lang.locale);
      const { unmount } = render(<Header />);
      const langBtn = screen.getAllByLabelText('change_language')[0];
      fireEvent.click(langBtn);
      
      const label = await screen.findByText(lang.label);
      expect(label).toBeInTheDocument();

      const item = await screen.findByText(lang.item);
      fireEvent.click(item);
      expect(mockReplace).toHaveBeenCalledWith('/', { locale: lang.locale });

      unmount();
    }
  });

  it('closes the mobile menu when the app directory is selected', async () => {
    render(<Header />);
    fireEvent.click(screen.getByLabelText('toggle_navigation'));

    const description = await screen.findByText('directory_desc');
    expect(description.closest('a')).toHaveAttribute('href', '/directory');
    fireEvent.click(description);

    await waitFor(() => expect(description).not.toBeInTheDocument());
  });
});
