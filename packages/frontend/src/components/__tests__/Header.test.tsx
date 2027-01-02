// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/utils';
import { Header } from '../Header';
import { useRouter } from '@/i18n/routing';
import { useSearchParams } from 'next/navigation';

const { mockUseTheme, mockSetTheme } = vi.hoisted(() => ({
  mockUseTheme: vi.fn(),
  mockSetTheme: vi.fn(),
}));

vi.mock('@/providers/ThemeProvider', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/providers/ThemeProvider')>();
  return {
    ...actual,
    useTheme: () => mockUseTheme(),
  };
});

type MockLinkProps = Omit<React.ComponentProps<'a'>, 'href'> & {
  href: string | { pathname: string; hash?: string };
  locale?: string;
  prefetch?: boolean;
};

// Mock routing
const mockUsePathname = vi.fn(() => '/');
vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href, onClick, locale: _locale, prefetch: _prefetch, ...props }: MockLinkProps) => (
    <a
      href={typeof href === 'string' ? href : href.pathname}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
      {...props}
    >
      {children}
    </a>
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

function openLanguageMenu() {
  const langBtn = screen.getAllByLabelText('change_language')[0];
  fireEvent.keyDown(langBtn, { key: 'Enter' });
}

describe('Header', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUsePathname.mockReturnValue('/');
    mockUseLocale.mockReturnValue('en');
    mockUseTheme.mockReturnValue({ resolvedTheme: 'light', setTheme: mockSetTheme });
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams() as any);
    document.documentElement.classList.remove('light', 'dark');
  });

  it('renders logo and navigation links', async () => {
    render(<Header />);
    await waitFor(() => expect(screen.getByText('atpassport')).toBeInTheDocument());
    expect(screen.getAllByRole('link', { name: 'handles' }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: 'directory' }).length).toBeGreaterThan(0);
  });

  it('marks the active desktop navigation link with aria-current and data-active', () => {
    mockUsePathname.mockReturnValue('/directory');
    render(<Header />);

    const links = screen.getAllByRole('link', { name: 'directory' });
    const activeLink = links.find((link) => link.getAttribute('aria-current') === 'page');
    expect(activeLink).toBeDefined();
    expect(activeLink).toHaveAttribute('data-active', 'true');

    const inactiveLink = screen.getAllByRole('link', { name: 'handles' })[0];
    expect(inactiveLink).not.toHaveAttribute('aria-current');
  });

  it('renders both theme icons in the toggle button on initial render', () => {
    render(<Header />);
    const toggleBtn = screen.getAllByLabelText(/toggle_color_scheme/i)[0];
    const sun = toggleBtn.querySelector('svg.dark\\:block');
    const moon = toggleBtn.querySelector('svg.dark\\:hidden');
    expect(sun).toBeInTheDocument();
    expect(sun).toHaveClass('hidden');
    expect(moon).toBeInTheDocument();
    expect(toggleBtn.querySelectorAll('svg')).toHaveLength(2);
  });

  it('falls back to documentElement class for theme toggling when resolvedTheme is undefined', () => {
    mockUseTheme.mockReturnValue({ resolvedTheme: undefined, setTheme: mockSetTheme });

    render(<Header />);
    document.documentElement.classList.add('dark');
    const toggleBtn = screen.getAllByLabelText(/toggle_color_scheme/i)[0];
    fireEvent.click(toggleBtn);

    expect(mockSetTheme).toHaveBeenCalledWith('light');
  });

  it('falls back to light when resolvedTheme is undefined and no dark class is set', () => {
    mockUseTheme.mockReturnValue({ resolvedTheme: undefined, setTheme: mockSetTheme });

    render(<Header />);
    const toggleBtn = screen.getAllByLabelText(/toggle_color_scheme/i)[0];
    fireEvent.click(toggleBtn);

    expect(mockSetTheme).toHaveBeenCalledWith('dark');
  });

  it('toggles color scheme to dark', async () => {
    render(<Header />);
    const toggleBtns = screen.getAllByLabelText(/toggle_color_scheme/i);
    fireEvent.click(toggleBtns[0]);
    expect(mockSetTheme).toHaveBeenCalledWith('dark');
  });

  it('toggles color scheme to light if dark', async () => {
    mockUseTheme.mockReturnValue({ resolvedTheme: 'dark', setTheme: mockSetTheme });

    render(<Header />);
    const toggleBtns = screen.getAllByLabelText(/toggle_color_scheme/i);
    fireEvent.click(toggleBtns[0]);
    expect(mockSetTheme).toHaveBeenCalledWith('light');
  });

  it('handles locale change', async () => {
    const mockReplace = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ replace: mockReplace } as any);

    render(<Header />);
    openLanguageMenu();

    const jaOption = await screen.findByText('日本語');
    fireEvent.click(jaOption);

    expect(mockReplace).toHaveBeenCalledWith('/', { locale: 'ja' });
  });

  it('handles locale change with searchParams', async () => {
    const mockReplace = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ replace: mockReplace } as any);
    vi.mocked(useSearchParams).mockReturnValue(new URLSearchParams('foo=bar') as any);

    render(<Header />);
    openLanguageMenu();

    const jaOption = await screen.findByText('日本語');
    fireEvent.click(jaOption);

    expect(mockReplace).toHaveBeenCalledWith('/?foo=bar', { locale: 'ja' });
  });

  it('falls back to / when switching a content-only path to an unsupported locale', async () => {
    const mockReplace = vi.fn();
    vi.mocked(useRouter).mockReturnValue({ replace: mockReplace } as any);
    mockUsePathname.mockReturnValue('/about');

    render(<Header />);
    openLanguageMenu();

    const ptOption = await screen.findByText('Português');
    fireEvent.click(ptOption);

    expect(mockReplace).toHaveBeenCalledWith('/', { locale: 'pt' });
  });

  it('covers various language labels in menu and clicking them', async () => {
    const languages = [
      { locale: 'pt', label: 'Selecionar Idioma', item: 'Português' },
      { locale: 'de', label: 'Sprache wählen', item: 'Deutsch' },
      { locale: 'fr', label: 'Choisir la langue', item: 'Français' },
      { locale: 'es', label: 'Seleccionar idioma', item: 'Español' },
      { locale: 'en', label: 'Select Language', item: 'English' },
    ];

    for (const lang of languages) {
      const mockReplace = vi.fn();
      vi.mocked(useRouter).mockReturnValue({ replace: mockReplace } as any);
      mockUseLocale.mockReturnValue(lang.locale);
      const { unmount } = render(<Header />);
      openLanguageMenu();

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

  it('renders the mobile sheet footer and close button', async () => {
    render(<Header />);
    fireEvent.click(screen.getByLabelText('toggle_navigation'));

    expect(await screen.findByText(/© \d{4} atpassport/)).toBeInTheDocument();
    const closeButton = screen.getByLabelText('filter_close');
    fireEvent.click(closeButton);

    await waitFor(() => expect(screen.queryByText('directory_desc')).not.toBeInTheDocument());
  });
});
