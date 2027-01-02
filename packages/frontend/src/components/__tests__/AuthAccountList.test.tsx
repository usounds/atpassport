// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '../../test/utils';
import { AuthAccountList } from '../AuthAccountList';
import { type AssociationWithProfile } from '@/lib/models';
import * as actions from '@/lib/actions';
import { toast } from 'sonner';

// Mock routing
vi.mock('@/i18n/routing', () => ({
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
  usePathname: () => '/',
  useRouter: () => ({
    replace: vi.fn(),
    push: vi.fn(),
  }),
}));

// Mock nextjs-toploader
vi.mock('nextjs-toploader', () => ({
  useTopLoader: () => ({
    start: vi.fn(),
    done: vi.fn(),
    stop: vi.fn(),
  }),
}));

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    loading: vi.fn(),
  },
}));

// Mock next-intl (partial mock for Auth messages)
vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: (namespace?: string) => {
      if (namespace === 'Auth') {
        return (key: string, values?: Record<string, string | number>) => {
          const messages: Record<string, string> = {
            'title': 'Authentication',
            'destination': 'Sign in to',
            'departure': 'Departing for {domain}',
            'authenticating_message': 'Authenticating {domain} via {pds}',
            'no_accounts': 'No accounts found',
            'manage_account': 'Manage Account',
            'move_up': 'Move Up',
            'move_down': 'Move Down',
            'refresh_metadata': 'Refresh Metadata',
            'delete': 'Delete',
            'confirm_delete_title': 'Confirm Delete',
            'confirm_delete_text': 'Are you sure?',
            'cancel': 'Cancel',
            'unverified_domain_title': 'Unverified Domain',
            'unverified_domain_message': 'Domain {domain} is not verified',
            'cancel_and_return': 'Cancel and go back',
            'choose_manually': 'Choose manually',
            'express_destination': 'For {domain}',
            'express_auto_departing': 'Auto-departing with Express Pass',
            'express_paused': 'Auto-redirect paused',
            'first_use_title': 'First time using this app',
            'first_use_notice': 'Domain ownership does not guarantee app safety',
            'first_use_message': 'Check the actual destination before sharing account information',
            'first_use_origin': 'Actual destination',
            'first_use_account': 'Share account information for {handle}',
            'confirm_and_continue': 'Confirm and continue',
          };
          let msg = messages[key] || key;
          if (values) {
            Object.keys(values).forEach(k => {
              msg = msg.replace(`{${k}}`, String(values[k]));
            });
          }
          return msg;
        };
      }
      return actual.useTranslations(namespace);
    },
  };
});

// Mock lib/actions
vi.mock('@/lib/actions', () => ({
  refreshAssociation: vi.fn(async () => true),
  removeAssociation: vi.fn(async () => true),
  moveAssociation: vi.fn(async () => true),
  touchSessionAction: vi.fn(() => Promise.resolve()),
}));

describe('AuthAccountList', () => {
  const mockItems: AssociationWithProfile[] = [
    {
      uuid: 'u1',
      did: 'did:plc:1',
      handle: 'user1.test' as any,
      pdsUrl: 'https://pds1.com',
      profile: { did: 'did:plc:1', handle: 'user1.test' as any, displayName: 'User One' },
      createdAt: '2023-01-01',
    },
    {
      uuid: 'u2',
      did: 'did:plc:2',
      handle: 'user2.test' as any,
      pdsUrl: 'https://pds2.com',
      profile: { did: 'did:plc:2', handle: 'user2.test' as any, displayName: 'User Two' },
      createdAt: '2023-01-02',
    }
  ];

  const openMenu = (button: HTMLElement) => {
    fireEvent.keyDown(button, { key: 'Enter' });
  };

  const getMenuButtons = () =>
    screen.getAllByRole('button', { name: /Manage Account/i });

  beforeEach(() => {
    vi.clearAllMocks();
    // Mock window.location.replace and assign
    vi.stubGlobal('location', {
      replace: vi.fn(),
      assign: vi.fn(),
      origin: 'https://atpassport.net',
      pathname: '/auth',
      href: 'https://atpassport.net/auth',
    });
  });

  it('renders a list of accounts', () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />);
    
    expect(screen.getByText('User One')).toBeInTheDocument();
    expect(screen.getByText('@user1.test')).toBeInTheDocument();
    expect(screen.getByText('User Two')).toBeInTheDocument();
    expect(screen.getByText('@user2.test')).toBeInTheDocument();
  });

  it('marks the session as used when the sign-in list is shown', () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />);
    expect(actions.touchSessionAction).toHaveBeenCalledTimes(1);
  });

  it('does not touch the session when there are no handles', () => {
    render(<AuthAccountList initialItems={[]} domain="example.com" callback="https://callback.com" />);
    expect(actions.touchSessionAction).not.toHaveBeenCalled();
  });

  it('shows unverified alert when isVerified is false', () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" isVerified={false} />);
    expect(screen.getByText('Unverified Domain')).toBeInTheDocument();
  });

  it('shows no accounts message when list is empty', () => {
    render(<AuthAccountList initialItems={[]} domain="example.com" callback="https://callback.com" />);
    expect(screen.getByText('No accounts found')).toBeInTheDocument();
  });

  it('handles item selection and shows authenticating state', async () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com?existing=1" />);
    
    const item = screen.getByText('User One');
    await act(async () => {
      fireEvent.click(item);
    });

    expect(screen.getByRole('heading', { name: 'Departing for example.com' })).toBeInTheDocument();
    expect(screen.getByText('@user1.test')).toBeInTheDocument();
    expect(screen.getByText('User One')).toBeInTheDocument();
    expect(screen.getByText('DEPARTURE')).toBeVisible();
    expect(screen.getAllByText('example.com')[0]).toBeVisible();
    expect(screen.getByText(/^\d{4}\.\d{2}\.\d{2}$/)).toBeVisible();
    expect(screen.queryByTestId('auth-account-select')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Choose manually' })).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Authenticating example.com via pds1.com');
    expect(screen.getByText('Authenticating example.com via pds1.com')).toBeInTheDocument();
    
    // Should have called window.location.replace with combined search params
    expect(window.location.replace).toHaveBeenCalledWith(expect.stringContaining('existing=1'));
    expect(window.location.replace).toHaveBeenCalledWith(expect.stringContaining('username=user1.test'));
  });

  it('shows different messages based on domain match', () => {
    const { rerender } = render(<AuthAccountList initialItems={mockItems} domain="different.com" callback="http://cb" isVerified={true} />);
    // When isVerified is true but items don't match, it should show RegisterForm
    expect(screen.getByText('Authentication')).toBeInTheDocument();

    rerender(<AuthAccountList initialItems={mockItems} domain="user1.test" callback="http://cb" isVerified={false} />);
    expect(screen.getByText('Unverified Domain')).toBeInTheDocument();
  });

  it('filters items correctly based on domain', () => {
    render(<AuthAccountList initialItems={mockItems} domain="user1.test" callback="http://cb" />);
    // Both items should still be visible as options
    expect(screen.getByText('User One')).toBeInTheDocument();
    expect(screen.getByText('User Two')).toBeInTheDocument();
  });

  it('calls removeAssociation when deleting an item', async () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />);

    const menuButtons = getMenuButtons();
    openMenu(menuButtons[0]);

    const deleteItem = await screen.findByRole('menuitem', { name: 'Delete' });
    await act(async () => {
      fireEvent.click(deleteItem);
    });

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Confirm Delete')).toBeInTheDocument();

    const confirmButton = within(dialog).getByRole('button', { name: 'Delete' });
    await act(async () => {
      fireEvent.click(confirmButton);
    });

    await waitFor(() => {
      expect(actions.removeAssociation).toHaveBeenCalledWith('did:plc:1');
    });
  });

  it('cancels deletion when cancel button is clicked', async () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />);

    const menuButtons = getMenuButtons();
    openMenu(menuButtons[0]);

    const deleteItem = await screen.findByRole('menuitem', { name: 'Delete' });
    await act(async () => {
      fireEvent.click(deleteItem);
    });

    const dialog = await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(actions.removeAssociation).not.toHaveBeenCalled();
  });

  it('calls moveAssociation up when move up is clicked', async () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />);

    const menuButtons = getMenuButtons();
    openMenu(menuButtons[1]);

    const moveUpItem = await screen.findByRole('menuitem', { name: /Move Up/i });
    await act(async () => {
      fireEvent.click(moveUpItem);
    });
    expect(actions.moveAssociation).toHaveBeenCalledWith('did:plc:2', 'up');
  });

  it('calls moveAssociation down when move down is clicked', async () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />);

    const menuButtons = getMenuButtons();
    openMenu(menuButtons[0]);

    const moveDownItem = await screen.findByRole('menuitem', { name: /Move Down/i });
    await act(async () => {
      fireEvent.click(moveDownItem);
    });
    expect(actions.moveAssociation).toHaveBeenCalledWith('did:plc:1', 'down');
  });

  it('calls refreshAssociation when refresh metadata is clicked', async () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />);

    const menuButtons = getMenuButtons();
    openMenu(menuButtons[0]);

    const refreshItem = await screen.findByRole('menuitem', { name: 'Refresh Metadata' });
    await act(async () => {
      fireEvent.click(refreshItem);
    });
    expect(actions.refreshAssociation).toHaveBeenCalledWith('did:plc:1');
  });

  it('uses fallback for missing profile information', () => {
    const itemWithNoProfile: AssociationWithProfile[] = [{
      uuid: 'u3',
      did: 'did:plc:3',
      handle: 'noprofile.test' as any,
      pdsUrl: 'https://pds.com',
      createdAt: '2023-01-01',
    }];
    render(<AuthAccountList initialItems={itemWithNoProfile} domain="example.com" callback="https://callback.com" />);
    
    expect(screen.getByText('@noprofile.test')).toBeInTheDocument();
    // displayName falls back to handle in AssociationItem
  });

  it('hides the cancel button for clients that did not opt in', () => {
    render(<AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />);
    expect(screen.queryByText('Cancel and go back')).not.toBeInTheDocument();
  });

  it('returns to the app with the cancel URL when the user cancels', () => {
    const cancelUrl = 'https://example.com/cb?error=access_denied&atpstate=s';
    render(
      <AuthAccountList
        initialItems={mockItems}
        domain="example.com"
        callback="https://example.com/cb"
        atpstate="s"
        cancelUrl={cancelUrl}
      />,
    );
    const link = screen.getByRole('link', { name: 'Cancel and go back' });
    expect(link).toHaveAttribute('href', cancelUrl);
    fireEvent.click(link);
    expect(window.location.replace).toHaveBeenCalledWith(cancelUrl);
  });

  describe('first-use app confirmation', () => {
    it('shows the actual origin and waits for handle selection before continuing', async () => {
      vi.useFakeTimers();
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json({ redirectUrl: 'https://app.example/callback?username=user1.test' }),
      );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            appOrigin="https://app.example:443"
            callback="https://app.example/callback"
            atpstate="state-1"
            isVerified
            expressLogin
            requiresConfirmation
            secureCompletion
          />,
        );

        expect(screen.getByTestId('first-use-notice')).toHaveTextContent('Domain ownership does not guarantee app safety');
        expect(screen.getByTestId('first-use-notice')).toHaveTextContent('https://app.example:443');
        act(() => { vi.advanceTimersByTime(5000); });
        expect(window.location.replace).not.toHaveBeenCalled();
        expect(fetchSpy).not.toHaveBeenCalled();
        vi.useRealTimers();

        fireEvent.click(screen.getByTestId('auth-account-select'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith(
          '/api/authentication/complete',
          expect.objectContaining({
            body: JSON.stringify({
              callback: 'https://app.example/callback',
              atpstate: 'state-1',
              did: 'did:plc:1',
              confirm: true,
              verified: true,
            }),
          }),
        ));
        await waitFor(() => expect(window.location.replace).toHaveBeenCalledWith(
          'https://app.example/callback?username=user1.test',
        ));
      } finally {
        fetchSpy.mockRestore();
        vi.useRealTimers();
      }
    });

    it('continues directly with confirm=true when selecting a handle for a first-use app', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json({ redirectUrl: 'https://app.example/callback?username=user1.test' }),
      );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            appOrigin="https://app.example"
            callback="https://app.example/callback"
            atpstate="state-1"
            isVerified
            requiresConfirmation
            secureCompletion
          />,
        );
        fireEvent.click(screen.getByTestId('auth-account-select'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith(
          '/api/authentication/complete',
          expect.objectContaining({
            body: JSON.stringify({
              callback: 'https://app.example/callback',
              atpstate: 'state-1',
              did: 'did:plc:1',
              confirm: true,
              verified: true,
            }),
          }),
        ));
        await waitFor(() => expect(window.location.replace).toHaveBeenCalledWith(
          'https://app.example/callback?username=user1.test',
        ));
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('clears first-use confirmation UI when verification is lost after selecting a handle', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        Response.json({ error: 'verification_required' }, { status: 403 }),
      );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            appOrigin="https://app.example"
            callback="https://app.example/callback"
            atpstate="state-1"
            isVerified
            requiresConfirmation
            secureCompletion
          />,
        );

        expect(screen.getByTestId('first-use-notice')).toBeInTheDocument();
        fireEvent.click(screen.getByTestId('auth-account-select'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

        await waitFor(() => expect(screen.getByText('Unverified Domain')).toBeInTheDocument());
        expect(screen.queryByTestId('first-use-notice')).not.toBeInTheDocument();
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/authentication/complete',
          expect.objectContaining({
            body: JSON.stringify({
              callback: 'https://app.example/callback',
              atpstate: 'state-1',
              did: mockItems[0].did,
              confirm: true,
              verified: true,
            }),
          }),
        );
        expect(window.location.replace).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('restores the first-use notice when consent expires after render and retries with confirm=true', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(Response.json(
          { error: 'confirmation_required', appOrigin: 'https://app.example' },
          { status: 403 },
        ))
        .mockResolvedValueOnce(
          Response.json({ redirectUrl: 'https://app.example/callback?username=user1.test' }),
        );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            appOrigin="https://app.example"
            callback="https://app.example/callback"
            atpstate="state-1"
            isVerified
            secureCompletion
          />,
        );
        expect(screen.queryByTestId('first-use-notice')).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('auth-account-select'));
        await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));
        expect(fetchSpy).toHaveBeenNthCalledWith(
          1,
          '/api/authentication/complete',
          expect.objectContaining({
            body: JSON.stringify({
              callback: 'https://app.example/callback',
              atpstate: 'state-1',
              did: mockItems[0].did,
              confirm: true,
              verified: true,
            }),
          }),
        );

        await waitFor(() => expect(screen.getByTestId('first-use-notice')).toBeInTheDocument());
        expect(window.location.replace).not.toHaveBeenCalled();
        expect(screen.getByTestId('auth-account-select')).toBeVisible();

        fireEvent.click(screen.getByTestId('auth-account-select'));
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
        expect(fetchSpy).toHaveBeenNthCalledWith(
          2,
          '/api/authentication/complete',
          expect.objectContaining({
            body: JSON.stringify({
              callback: 'https://app.example/callback',
              atpstate: 'state-1',
              did: mockItems[0].did,
              confirm: true,
              verified: true,
            }),
          }),
        );
        await waitFor(() => {
          expect(window.location.replace).toHaveBeenCalledWith(
            'https://app.example/callback?username=user1.test',
          );
        }, { timeout: 2000 });
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('continues without a dialog for an already confirmed origin and sends confirm=true', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        Response.json({ redirectUrl: 'https://app.example/callback?username=user1.test' }),
      );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            appOrigin="https://app.example"
            callback="https://app.example/callback"
            isVerified
            secureCompletion
          />,
        );
        fireEvent.click(screen.getByTestId('auth-account-select'));

        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
        await waitFor(() => expect(fetchSpy).toHaveBeenCalledWith(
          '/api/authentication/complete',
          expect.objectContaining({
            body: JSON.stringify({
              callback: 'https://app.example/callback',
              atpstate: undefined,
              did: 'did:plc:1',
              confirm: true,
              verified: true,
            }),
          }),
        ));
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('Express Login', () => {
    it('shows circular indicator first, stamps DEPARTURE after 2000ms, and redirects after departure delay', () => {
      vi.useFakeTimers();
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="example.com"
            callback="https://example.com/cb?existing=1"
            atpstate="state-1"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
          />,
        );

        expect(screen.getByRole('heading', { name: 'Departing for example.com' })).toBeInTheDocument();
        expect(screen.getByText('For example.com')).toBeInTheDocument();
        expect(screen.getByText('Auto-departing with Express Pass')).toBeInTheDocument();
        expect(screen.getByTestId('express-countdown')).toBeInTheDocument();
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Choose manually' })).toBeInTheDocument();
        expect(screen.queryByTestId('auth-account-select')).not.toBeInTheDocument();
        expect(window.location.replace).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(1999);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();
        expect(window.location.replace).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(screen.getByText('DEPARTURE')).toBeVisible();
        expect(screen.queryByTestId('express-countdown')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Choose manually' })).not.toBeInTheDocument();
        expect(window.location.replace).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(459);
        });
        expect(window.location.replace).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(window.location.replace).toHaveBeenCalledWith(expect.stringContaining('username=user1.test'));
        expect(window.location.replace).toHaveBeenCalledWith(expect.stringContaining('atpstate=state-1'));
      } finally {
        vi.useRealTimers();
      }
    });

    it('pauses the express countdown while hovering the fallback button and resumes on leave', () => {
      vi.useFakeTimers();
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="example.com"
            callback="https://example.com/cb"
            atpstate="state-1"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
          />,
        );

        const button = screen.getByRole('button', { name: 'Choose manually' });
        act(() => {
          vi.advanceTimersByTime(800);
        });
        fireEvent.mouseEnter(button);
        expect(screen.getByText('Auto-redirect paused')).toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(5000);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();
        expect(window.location.replace).not.toHaveBeenCalled();

        fireEvent.mouseLeave(button);
        expect(screen.queryByText('Auto-redirect paused')).not.toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(1199);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(screen.getByText('DEPARTURE')).toBeVisible();

        act(() => {
          vi.advanceTimersByTime(460);
        });
        expect(window.location.replace).toHaveBeenCalledWith(expect.stringContaining('username=user1.test'));
      } finally {
        vi.useRealTimers();
      }
    });

    it('cancels express redirect when returning via back_forward navigation', () => {
      vi.useFakeTimers();
      const getEntriesSpy = vi
        .spyOn(performance, 'getEntriesByType')
        .mockReturnValue([{ type: 'back_forward', name: window.location.href } as PerformanceNavigationTiming]);
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="example.com"
            callback="https://example.com/cb"
            atpstate="state-1"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
          />,
        );

        act(() => {
          vi.advanceTimersByTime(0);
        });

        expect(screen.getByText('Authentication')).toBeInTheDocument();
        expect(screen.getByTestId('auth-account-select')).toBeInTheDocument();

        vi.advanceTimersByTime(3000);
        expect(window.location.replace).not.toHaveBeenCalled();
      } finally {
        getEntriesSpy.mockRestore();
        vi.useRealTimers();
      }
    });

    it('does not cancel a new sign-in because an earlier document was restored through history', () => {
      vi.useFakeTimers();
      const getEntriesSpy = vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
        { type: 'back_forward', name: 'https://atpassport.net/ja/directory' } as PerformanceNavigationTiming,
      ]);
      try {
        render(<AuthAccountList initialItems={[mockItems[0]]} domain="example.com"
          callback="https://example.com/cb" isVerified expressLogin />);
        expect(screen.getByRole('button', { name: 'Choose manually' })).toBeVisible();
        act(() => { vi.advanceTimersByTime(2000); });
        act(() => { vi.advanceTimersByTime(500); });
        expect(window.location.replace).toHaveBeenCalledWith(expect.stringContaining('username=user1.test'));
      } finally {
        getEntriesSpy.mockRestore();
        vi.useRealTimers();
      }
    });

    it('cancels express redirect when restored from bfcache (pageshow persisted)', () => {
      vi.useFakeTimers();
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="example.com"
            callback="https://example.com/cb"
            atpstate="state-1"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
          />,
        );

        act(() => {
          const event = new Event('pageshow') as PageTransitionEvent;
          Object.defineProperty(event, 'persisted', { value: true });
          window.dispatchEvent(event);
        });

        expect(screen.getByText('Authentication')).toBeInTheDocument();
        vi.advanceTimersByTime(3000);
        expect(window.location.replace).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('cancels express redirect and returns to the selection list when Choose manually is clicked', () => {
      vi.useFakeTimers();
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="example.com"
            callback="https://example.com/cb"
            atpstate="state-1"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
          />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Choose manually' }));

        expect(screen.getByText('Authentication')).toBeInTheDocument();
        expect(screen.getByTestId('auth-account-select')).toBeInTheDocument();

        vi.advanceTimersByTime(2000);
        expect(window.location.replace).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('auto-selects the targeted handle when 2+ handles exist and uses 4000ms delay for long setting', () => {
      vi.useFakeTimers();
      try {
        render(
          <AuthAccountList
            initialItems={mockItems}
            domain="example.com"
            callback="https://example.com/cb"
            atpstate="state-2"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
            expressTargetDid="did:plc:2"
            expressDelay="long"
          />,
        );

        expect(screen.getByRole('heading', { name: 'Departing for example.com' })).toBeInTheDocument();
        expect(screen.getByText('@user2.test')).toBeInTheDocument();
        expect(screen.getByTestId('express-countdown')).toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(3999);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();
        expect(window.location.replace).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(screen.getByText('DEPARTURE')).toBeVisible();

        act(() => {
          vi.advanceTimersByTime(460);
        });
        expect(window.location.replace).toHaveBeenCalledWith(expect.stringContaining('username=user2.test'));
      } finally {
        vi.useRealTimers();
      }
    });

    it('returns to full multi-handle selection list when Choose manually is clicked on targeted handle', () => {
      vi.useFakeTimers();
      try {
        render(
          <AuthAccountList
            initialItems={mockItems}
            domain="example.com"
            callback="https://example.com/cb"
            atpstate="state-2"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
            expressTargetDid="did:plc:2"
          />,
        );

        fireEvent.click(screen.getByRole('button', { name: 'Choose manually' }));

        expect(screen.getByText('Authentication')).toBeInTheDocument();
        expect(screen.getByText('@user1.test')).toBeInTheDocument();
        expect(screen.getByText('@user2.test')).toBeInTheDocument();

        vi.advanceTimersByTime(5000);
        expect(window.location.replace).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([
      { label: 'unverified domain', items: [mockItems[0]], isVerified: false, isLoopback: false, expressLogin: true },
      { label: 'loopback callback', items: [mockItems[0]], isVerified: true, isLoopback: true, expressLogin: true },
      { label: 'multiple handles without target', items: mockItems, isVerified: true, isLoopback: false, expressLogin: true, expressTargetDid: null },
      { label: 'multiple handles with non-existent target', items: mockItems, isVerified: true, isLoopback: false, expressLogin: true, expressTargetDid: 'did:plc:missing' },
      { label: 'expressLogin disabled', items: [mockItems[0]], isVerified: true, isLoopback: false, expressLogin: false },
    ])('shows selection list when $label', ({ items, isVerified, isLoopback, expressLogin, expressTargetDid }) => {
      render(
        <AuthAccountList
          initialItems={items}
          domain="example.com"
          callback="https://example.com/cb"
          isVerified={isVerified}
          isLoopback={isLoopback}
          expressLogin={expressLogin}
          expressTargetDid={expressTargetDid}
        />,
      );

      expect(screen.getByText('Authentication')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: 'Departing for example.com' })).not.toBeInTheDocument();
      expect(window.location.replace).not.toHaveBeenCalled();
    });
  });

  describe('direct sign-in initiation and legal links', () => {
    it('renders safe HTTPS legal links, calls /api/boarding/start, and navigates in the same tab', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        Response.json({ redirectUrl: 'https://app.example/auth/atpassport' }),
      );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            callback="https://app.example/auth/atpassport"
            appOrigin="https://app.example"
            isVerified
            boarding={{
              domain: 'app.example',
              boardingUrl: 'https://app.example/auth/atpassport',
            }}
            termsOfServiceUrl="https://app.example/terms"
            privacyPolicyUrl="https://app.example/privacy"
          />,
        );

        expect(screen.queryByText('legal_notice')).not.toBeInTheDocument();
        const termsLink = screen.getByRole('link', { name: 'terms_of_service' });
        const privacyLink = screen.getByRole('link', { name: 'privacy_policy' });
        const selectButton = screen.getByTestId('auth-account-select');
        expect(termsLink).toHaveAttribute('href', 'https://app.example/terms');
        expect(privacyLink).toHaveAttribute('href', 'https://app.example/privacy');
        expect(termsLink.compareDocumentPosition(selectButton) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

        fireEvent.click(screen.getByTestId('auth-account-select'));
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/boarding/start',
          expect.objectContaining({
            method: 'POST',
            credentials: 'same-origin',
            body: JSON.stringify({
              domain: 'app.example',
              did: mockItems[0].did,
              appOrigin: 'https://app.example',
              confirm: true,
            }),
          }),
        );
        await waitFor(() => {
          expect(window.location.replace).toHaveBeenCalledWith('https://app.example/auth/atpassport');
          expect(window.location.assign).not.toHaveBeenCalled();
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('supports Express Pass auto-start for direct sign-in initiation', async () => {
      vi.useFakeTimers();
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        Response.json({ redirectUrl: 'https://app.example/auth/atpassport' }),
      );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            callback="https://app.example/auth/atpassport"
            appOrigin="https://app.example"
            isVerified
            expressLogin
            boarding={{
              domain: 'app.example',
              boardingUrl: 'https://app.example/auth/atpassport',
            }}
            termsOfServiceUrl="https://app.example/terms"
            privacyPolicyUrl="https://app.example/privacy"
          />,
        );

        expect(screen.getByRole('heading', { name: 'Departing for app.example' })).toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'terms_of_service' })).not.toBeInTheDocument();
        expect(screen.queryByRole('link', { name: 'privacy_policy' })).not.toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(2000);
        });
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/boarding/start',
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
              domain: 'app.example',
              did: mockItems[0].did,
              appOrigin: 'https://app.example',
            }),
          }),
        );
        await act(async () => {
          await Promise.resolve();
          vi.advanceTimersByTime(500);
        });
        expect(window.location.replace).toHaveBeenCalledWith('https://app.example/auth/atpassport');
        expect(window.location.assign).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
        vi.useRealTimers();
      }
    });

    it('falls back to manual selection when Express completion loses verification', async () => {
      vi.useFakeTimers();
      const fetchSpy = vi.spyOn(globalThis, 'fetch')
        .mockResolvedValueOnce(Response.json({ error: 'verification_required' }, { status: 403 }))
        .mockResolvedValueOnce(
          Response.json({ redirectUrl: 'https://app.example/callback?username=user1.test' }),
        );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            callback="https://app.example/callback"
            atpstate="state-1"
            appOrigin="https://app.example"
            isVerified
            isLoopback={false}
            expressLogin
            secureCompletion
          />,
        );

        expect(screen.getByRole('heading', { name: 'Departing for app.example' })).toBeInTheDocument();
        act(() => {
          vi.advanceTimersByTime(2000);
        });
        expect(fetchSpy).toHaveBeenCalledWith(
          '/api/authentication/complete',
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
              callback: 'https://app.example/callback',
              atpstate: 'state-1',
              did: mockItems[0].did,
              express: true,
              verified: true,
            }),
          }),
        );
        await act(async () => {
          await Promise.resolve();
          await Promise.resolve();
          vi.advanceTimersByTime(500);
        });

        expect(window.location.replace).not.toHaveBeenCalled();
        expect(screen.getByText('Authentication')).toBeInTheDocument();
        expect(screen.getByText('Unverified Domain')).toBeInTheDocument();
        expect(screen.getByText('Domain app.example is not verified')).toBeInTheDocument();
        expect(screen.getByTestId('auth-account-select')).toBeVisible();

        fireEvent.click(screen.getByTestId('auth-account-select'));
        expect(fetchSpy).toHaveBeenNthCalledWith(
          2,
          '/api/authentication/complete',
          expect.objectContaining({
            body: JSON.stringify({
              callback: 'https://app.example/callback',
              atpstate: 'state-1',
              did: mockItems[0].did,
              confirm: true,
            }),
          }),
        );
        await act(async () => {
          await Promise.resolve();
          await Promise.resolve();
          vi.advanceTimersByTime(500);
        });
        expect(window.location.replace).toHaveBeenCalledWith('https://app.example/callback?username=user1.test');
      } finally {
        fetchSpy.mockRestore();
        vi.useRealTimers();
      }
    });

    it('resets the countdown to a full 2000ms after hiding and returning to the tab', () => {
      vi.useFakeTimers();
      const originalDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
      let visibility: DocumentVisibilityState = 'visible';
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => visibility,
      });
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="example.com"
            callback="https://example.com/cb"
            atpstate="state-1"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
          />,
        );

        act(() => {
          vi.advanceTimersByTime(1500);
          visibility = 'hidden';
          document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(screen.getByText('Auto-redirect paused')).toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(5000);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();
        expect(window.location.replace).not.toHaveBeenCalled();

        act(() => {
          visibility = 'visible';
          document.dispatchEvent(new Event('visibilitychange'));
        });
        expect(screen.queryByText('Auto-redirect paused')).not.toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(1999);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();
        expect(window.location.replace).not.toHaveBeenCalled();

        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(screen.getByText('DEPARTURE')).toBeVisible();
      } finally {
        if (originalDescriptor) {
          Object.defineProperty(document, 'visibilityState', originalDescriptor);
        } else {
          delete (document as { visibilityState?: DocumentVisibilityState }).visibilityState;
        }
        vi.useRealTimers();
      }
    });

    it('pauses on window blur and requires a full 2000ms after window focus', () => {
      vi.useFakeTimers();
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="example.com"
            callback="https://example.com/cb"
            atpstate="state-1"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
          />,
        );

        act(() => {
          vi.advanceTimersByTime(1500);
          window.dispatchEvent(new Event('blur'));
        });
        expect(screen.getByText('Auto-redirect paused')).toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(5000);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();

        act(() => {
          window.dispatchEvent(new Event('focus'));
        });
        expect(screen.queryByText('Auto-redirect paused')).not.toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(1999);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(screen.getByText('DEPARTURE')).toBeVisible();
      } finally {
        vi.useRealTimers();
      }
    });

    it('resets on outside pointerdown and pauses while an external element has focus', () => {
      vi.useFakeTimers();
      const headerButton = document.createElement('button');
      document.body.appendChild(headerButton);
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="example.com"
            callback="https://example.com/cb"
            atpstate="state-1"
            isVerified={true}
            isLoopback={false}
            expressLogin={true}
          />,
        );

        act(() => {
          vi.advanceTimersByTime(1500);
          document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
        });

        act(() => {
          vi.advanceTimersByTime(1500);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();

        // Focusing an external button (e.g. Header menu/drawer) pauses countdown
        act(() => {
          headerButton.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
        });
        expect(screen.getByText('Auto-redirect paused')).toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(5000);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();

        // Moving focus out resumes with a full 2000ms
        act(() => {
          headerButton.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: null }));
        });
        expect(screen.queryByText('Auto-redirect paused')).not.toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(1999);
        });
        expect(screen.queryByText('DEPARTURE')).not.toBeInTheDocument();

        act(() => {
          vi.advanceTimersByTime(1);
        });
        expect(screen.getByText('DEPARTURE')).toBeVisible();
      } finally {
        headerButton.remove();
        vi.useRealTimers();
      }
    });
  });

  describe('legal link sharing and validation', () => {
    it('renders safe HTTPS legal links and excludes unsafe URLs in the first-use notice footer', () => {
      render(
        <AuthAccountList
          initialItems={[mockItems[0]]}
          domain="app.example"
          callback="https://app.example/callback"
          appOrigin="https://app.example"
          isVerified
          requiresConfirmation
          termsOfServiceUrl="https://app.example/terms"
          privacyPolicyUrl="https://user:pass@app.example/privacy"
        />,
      );

      const notice = screen.getByTestId('first-use-notice');
      const terms = within(notice).getByRole('link', { name: 'terms_of_service' });
      expect(terms).toHaveAttribute('href', 'https://app.example/terms');
      expect(terms).toHaveAttribute('target', '_blank');
      expect(terms).toHaveAttribute('rel', 'noopener noreferrer');
      expect(within(notice).queryByRole('link', { name: 'privacy_policy' })).not.toBeInTheDocument();
    });

    it('renders safe HTTPS legal links and excludes unsafe URLs in the normal legal bar', () => {
      render(
        <AuthAccountList
          initialItems={[mockItems[0]]}
          domain="app.example"
          callback="https://app.example/callback"
          isVerified
          termsOfServiceUrl="http://app.example/terms"
          privacyPolicyUrl="https://app.example/privacy"
        />,
      );

      expect(screen.queryByRole('link', { name: 'terms_of_service' })).not.toBeInTheDocument();
      const privacy = screen.getByRole('link', { name: 'privacy_policy' });
      expect(privacy).toHaveAttribute('href', 'https://app.example/privacy');
      expect(privacy).toHaveAttribute('target', '_blank');
      expect(privacy).toHaveAttribute('rel', 'noopener noreferrer');
    });
  });

  describe('notification errors', () => {
    it('calls toast.error when boarding start fails', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        Response.json({ error: 'failed' }, { status: 500 }),
      );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            callback="https://app.example/callback"
            isVerified
            boarding={{
              domain: 'app.example',
              boardingUrl: 'https://app.example/auth/atpassport',
            }}
          />,
        );

        fireEvent.click(screen.getByTestId('auth-account-select'));

        await waitFor(() => {
          expect(toast.error).toHaveBeenCalledWith('boarding_error_title', {
            description: 'boarding_failed',
            duration: 5000,
          });
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });

    it('calls toast.error when server completion fails', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
        Response.json({ error: 'verification_required' }, { status: 403 }),
      );
      try {
        render(
          <AuthAccountList
            initialItems={[mockItems[0]]}
            domain="app.example"
            callback="https://app.example/callback"
            appOrigin="https://app.example"
            isVerified
            secureCompletion
          />,
        );

        fireEvent.click(screen.getByTestId('auth-account-select'));

        await waitFor(() => {
          expect(toast.error).toHaveBeenCalledWith('boarding_error_title', {
            description: 'boarding_failed',
            duration: 5000,
          });
        });
      } finally {
        fetchSpy.mockRestore();
      }
    });
  });

  describe('focus restoration after deletion', () => {
    const openDeleteDialog = async (index: number) => {
      const menuButtons = getMenuButtons();
      openMenu(menuButtons[index]);
      fireEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
      return screen.findByRole('dialog');
    };

    it('moves focus to the next row menu button after deleting a middle row', async () => {
      const deferred = Promise.withResolvers<boolean>();
      vi.mocked(actions.removeAssociation).mockReturnValueOnce(deferred.promise);

      const { rerender } = render(
        <AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />,
      );

      const dialog = await openDeleteDialog(0);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      deferred.resolve(true);
      rerender(
        <AuthAccountList initialItems={[mockItems[1]]} domain="example.com" callback="https://callback.com" />,
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Manage Account @user2\.test/i })).toHaveFocus();
      });
    });

    it('moves focus to the previous row menu button after deleting the last row', async () => {
      const deferred = Promise.withResolvers<boolean>();
      vi.mocked(actions.removeAssociation).mockReturnValueOnce(deferred.promise);

      const { rerender } = render(
        <AuthAccountList initialItems={mockItems} domain="example.com" callback="https://callback.com" />,
      );

      const dialog = await openDeleteDialog(1);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      deferred.resolve(true);
      rerender(
        <AuthAccountList initialItems={[mockItems[0]]} domain="example.com" callback="https://callback.com" />,
      );

      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Manage Account @user1\.test/i })).toHaveFocus();
      });
    });

    it('moves focus to the empty-state handle input after deleting the final row', async () => {
      const deferred = Promise.withResolvers<boolean>();
      vi.mocked(actions.removeAssociation).mockReturnValueOnce(deferred.promise);

      const { rerender } = render(
        <AuthAccountList initialItems={[mockItems[0]]} domain="example.com" callback="https://callback.com" />,
      );

      const dialog = await openDeleteDialog(0);
      fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      deferred.resolve(true);
      rerender(
        <AuthAccountList initialItems={[]} domain="example.com" callback="https://callback.com" />,
      );

      await waitFor(() => {
        const handleInput = document.querySelector<HTMLInputElement>('input[name="handle"]');
        expect(handleInput).not.toBeNull();
        expect(handleInput).toHaveFocus();
      });
    });
  });
});
