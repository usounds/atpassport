// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@/test/utils';
import { RegisterForm } from '../RegisterForm';
import * as actions from '@/lib/actions';
import { publicAgent } from '@/lib/atproto';

vi.mock('@/lib/actions', () => ({
  registerHandle: vi.fn(),
  touchSessionAction: vi.fn(),
  initializeSession: vi.fn(),
}));
vi.mock('@/lib/atproto', () => ({
  publicAgent: {
    get: vi.fn(),
  },
}));

vi.mock('next/navigation', () => ({
  useSearchParams: vi.fn(() => new URLSearchParams()),
}));

vi.mock('@/i18n/routing', () => ({
  useRouter: vi.fn(() => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  })),
  Link: ({
    children,
    href,
    locale: _locale,
    prefetch: _prefetch,
    ...props
  }: {
    children: React.ReactNode;
    href: string;
    locale?: string;
    prefetch?: boolean;
  } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} {...props}>{children}</a>
  ),
}));

describe('RegisterForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(actions.initializeSession).mockResolvedValue(true);
    vi.mocked(publicAgent.get).mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers(),
      data: {
        actors: [
          { handle: 'alice.bsky.social', displayName: 'Alice', avatar: 'http://avatar1' },
          { handle: 'alice.example.com' },
        ],
      },
    } as any);
  });

  it('renders the inline registration form directly for a first-time visitor', () => {
    render(<RegisterForm handleCount={0} />);
    expect(screen.getByRole('combobox', { name: /handle/i })).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /get started/i })).toBeInTheDocument();
  });

  it('labels the button "Add Handle" once a handle is registered and keeps form collapsed', () => {
    render(<RegisterForm handleCount={1} />);
    expect(screen.getByRole('button', { name: /add handle/i })).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /handle/i })).not.toBeInTheDocument();
  });

  it('strips leading @ and lowercases input while typing, and normalizes on blur', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: '@Alice.TEST' } });
    expect(input).toHaveValue('alice.test');

    fireEvent.change(input, { target: { value: '@Alice' } });
    expect(input).toHaveValue('alice');
    fireEvent.blur(input);
    expect(input).toHaveValue('alice.bsky.social');
  });

  it('handles Enter key to register', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });
    render(<RegisterForm handleCount={1} />);
    
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });
    
    await act(async () => {
      fireEvent.change(input, { target: { value: 'user.test' } });
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    });
    
    await waitFor(() => {
      expect(actions.registerHandle).toHaveBeenCalledWith('user.test');
    });
  });

  it('renders inline handle suggestions, selects on click, and clears on empty/escape', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));

    const input = await screen.findByRole('combobox', { name: /handle/i });
    expect(input).toHaveAttribute('aria-autocomplete', 'list');
    expect(input).toHaveAttribute('aria-expanded', 'false');
    await act(async () => {
      fireEvent.change(input, { target: { value: 'ali' } });
    });

    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledWith(
        'app.bsky.actor.searchActorsTypeahead',
        expect.objectContaining({ params: expect.objectContaining({ q: 'ali', limit: 5 }) })
      );
      expect(screen.getByRole('listbox')).toBeInTheDocument();
    });

    const listbox = screen.getByRole('listbox', { name: /handle/i });
    expect(input).toHaveAttribute('aria-expanded', 'true');
    expect(input).toHaveAttribute('aria-controls', listbox.id);

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('@alice.bsky.social')).toBeInTheDocument();
    expect(screen.getByText('@alice.example.com')).toBeInTheDocument();

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(2);
    expect(options[0]).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(options[0]).toHaveAttribute('aria-selected', 'true');
    expect(input).toHaveAttribute('aria-activedescendant', options[0].id);

    // Selecting a suggestion fills the handle and hides the list
    fireEvent.click(screen.getByRole('option', { name: /alice\.bsky\.social/i }));
    expect(input).toHaveValue('alice.bsky.social');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-expanded', 'false');

    // Keyboard navigation: ArrowDown + Enter selects, Escape dismisses
    await act(async () => {
      fireEvent.change(input, { target: { value: 'alice' } });
    });
    await screen.findByRole('listbox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toBeInTheDocument();

    await act(async () => {
      fireEvent.change(input, { target: { value: 'ali2' } });
    });
    await screen.findByRole('listbox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input).toHaveValue('alice.bsky.social');
    expect(actions.registerHandle).not.toHaveBeenCalled();
  });

  it('handles suggestion lookup errors gracefully and clears when input is empty', async () => {
    vi.mocked(publicAgent.get).mockRejectedValueOnce(new Error('API Error'));
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'err' } });
    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledWith(
        'app.bsky.actor.searchActorsTypeahead',
        expect.objectContaining({ params: expect.objectContaining({ q: 'err', limit: 5 }) })
      );
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'ali' } });
    await screen.findByRole('listbox');

    await act(async () => {
      fireEvent.change(input, { target: { value: '' } });
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('collapses inline form and resets state when Cancel is clicked', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'something' } });

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    expect(screen.queryByRole('combobox', { name: /handle/i })).not.toBeInTheDocument();

    // Re-open to check if state was reset
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const newInput = await screen.findByRole('combobox', { name: /handle/i });
    expect(newInput).toHaveValue('');
  });

  it('normalizes handles correctly (appends .bsky.social if no dot)', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });
    render(<RegisterForm handleCount={1} />);
    
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });
    
    fireEvent.change(input, { target: { value: 'user' } });
    
    const registerBtn = screen.getByRole('button', { name: /^add$/i });
    fireEvent.click(registerBtn);
    
    await waitFor(() => {
      expect(actions.registerHandle).toHaveBeenCalledWith('user.bsky.social');
    });
  });

  it('shows checkbox when no handles are registered', async () => {
    render(<RegisterForm handleCount={0} />);

    const checkbox = await screen.findByRole('checkbox');
    expect(checkbox).toBeInTheDocument();
    expect(screen.getByText(/terms/i)).toBeInTheDocument();
  });

  it('hides checkbox when handles are already registered', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));

    await screen.findByRole('combobox', { name: /handle/i });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('calls initializeSession once before registerHandle when add button is clicked and agreed', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });

    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'test.bsky.social' } });

    const checkbox = await screen.findByRole('checkbox');
    fireEvent.click(checkbox);
    expect(actions.initializeSession).not.toHaveBeenCalled();

    const registerBtn = screen.getByRole('button', { name: /get started/i });
    fireEvent.click(registerBtn);

    await waitFor(() => {
      expect(actions.initializeSession).toHaveBeenCalledTimes(1);
      expect(actions.registerHandle).toHaveBeenCalledWith('test.bsky.social');
    });
    expect(vi.mocked(actions.initializeSession).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(actions.registerHandle).mock.invocationCallOrder[0]);
  });

  it('does not show loading spinner when checking terms and awaits session init on submit', async () => {
    let resolveInit!: (value: boolean) => void;
    vi.mocked(actions.initializeSession).mockImplementation(
      () => new Promise<boolean>((resolve) => {
        resolveInit = resolve;
      })
    );
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });

    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'test.bsky.social' } });

    const checkbox = await screen.findByRole('checkbox');
    fireEvent.click(checkbox);

    const registerBtn = screen.getByRole('button', { name: /get started/i });
    expect(registerBtn).not.toHaveAttribute('data-loading');
    expect(registerBtn).toBeEnabled();
    expect(actions.initializeSession).not.toHaveBeenCalled();

    fireEvent.click(registerBtn);
    await waitFor(() => {
      expect(actions.initializeSession).toHaveBeenCalledTimes(1);
    });
    expect(actions.registerHandle).not.toHaveBeenCalled();

    await act(async () => {
      resolveInit(true);
    });

    await waitFor(() => {
      expect(actions.registerHandle).toHaveBeenCalledWith('test.bsky.social');
    });
  });

  it('retries session initialization when initializeSession resolves without creating a session', async () => {
    vi.mocked(actions.initializeSession).mockResolvedValue(false);
    vi.mocked(actions.registerHandle)
      .mockResolvedValueOnce({ success: false, error: 'No session found' })
      .mockResolvedValueOnce({ success: true });

    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'test.bsky.social' } });
    fireEvent.click(await screen.findByRole('checkbox'));

    const registerBtn = screen.getByRole('button', { name: /get started/i });
    fireEvent.click(registerBtn);

    await waitFor(() => {
      expect(screen.getByText('No session found')).toBeInTheDocument();
    });
    expect(registerBtn).toBeEnabled();
    expect(actions.initializeSession).toHaveBeenCalledTimes(1);

    fireEvent.click(registerBtn);

    await waitFor(() => {
      expect(actions.registerHandle).toHaveBeenCalledTimes(2);
    });
    expect(actions.initializeSession).toHaveBeenCalledTimes(2);
  });

  it('ignores repeated submissions while session initialization is in flight', async () => {
    let resolveInit!: (value: boolean) => void;
    vi.mocked(actions.initializeSession).mockImplementation(
      () => new Promise<boolean>((resolve) => {
        resolveInit = resolve;
      })
    );
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });

    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'test.bsky.social' } });
    fireEvent.click(await screen.findByRole('checkbox'));

    const registerBtn = screen.getByRole('button', { name: /get started/i });
    fireEvent.click(registerBtn);
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(actions.initializeSession).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      resolveInit(true);
    });

    await waitFor(() => {
      expect(actions.registerHandle).toHaveBeenCalledTimes(1);
    });
    expect(actions.initializeSession).toHaveBeenCalledTimes(1);
    expect(actions.registerHandle).toHaveBeenCalledWith('test.bsky.social');
  });

  it('does not call initializeSession when only toggling the terms checkbox', async () => {
    render(<RegisterForm handleCount={0} />);

    const checkbox = await screen.findByRole('checkbox');
    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
    expect(checkbox).not.toBeChecked();
    fireEvent.click(checkbox);

    expect(actions.initializeSession).not.toHaveBeenCalled();
  });

  it('disables get started and does not register when handle is empty', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });
    render(<RegisterForm handleCount={0} />);

    const checkbox = await screen.findByRole('checkbox');
    fireEvent.click(checkbox);

    const registerBtn = screen.getByRole('button', { name: /get started/i });
    expect(registerBtn).toBeDisabled();
    fireEvent.click(registerBtn);

    expect(actions.registerHandle).not.toHaveBeenCalled();
    expect(actions.initializeSession).not.toHaveBeenCalled();
  });

  it('disables get started when handle contains only whitespace', async () => {
    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(await screen.findByRole('checkbox'));

    expect(screen.getByRole('button', { name: /get started/i })).toBeDisabled();
  });

  it('shows an error when submitting with Enter while handle is empty', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });
    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.click(await screen.findByRole('checkbox'));
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });

    await waitFor(() => {
      expect(screen.getByText(/please enter a handle/i)).toBeInTheDocument();
    });
    expect(actions.registerHandle).not.toHaveBeenCalled();
    expect(actions.initializeSession).not.toHaveBeenCalled();
  });

  it('initializes the session only once across repeated submissions', async () => {
    vi.mocked(actions.registerHandle)
      .mockResolvedValueOnce({ success: false, error: 'fail' })
      .mockResolvedValueOnce({ success: true });

    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'test.bsky.social' } });
    fireEvent.click(await screen.findByRole('checkbox'));

    const registerBtn = screen.getByRole('button', { name: /get started/i });
    fireEvent.click(registerBtn);

    await waitFor(() => {
      expect(screen.getByText('fail')).toBeInTheDocument();
    });
    expect(registerBtn).toBeEnabled();

    fireEvent.click(registerBtn);

    await waitFor(() => {
      expect(actions.registerHandle).toHaveBeenCalledTimes(2);
    });
    expect(actions.initializeSession).toHaveBeenCalledTimes(1);
  });

  it('logs session initialization failures and still attempts registration', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(actions.initializeSession).mockRejectedValueOnce(new Error('init failed'));
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });

    try {
      render(<RegisterForm handleCount={0} />);

      const input = await screen.findByRole('combobox', { name: /handle/i });
      fireEvent.change(input, { target: { value: 'test.bsky.social' } });
      fireEvent.click(await screen.findByRole('checkbox'));

      fireEvent.click(screen.getByRole('button', { name: /get started/i }));

      await waitFor(() => {
        expect(actions.registerHandle).toHaveBeenCalledWith('test.bsky.social');
      });
      expect(consoleError).toHaveBeenCalledWith('Failed to initialize session:', expect.any(Error));
    } finally {
      consoleError.mockRestore();
    }
  });

  it('does not call registerHandle if consent is required but not given', async () => {
    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'user.test' } });

    // Do NOT click checkbox

    const registerBtn = screen.getByRole('button', { name: /get started/i });
    fireEvent.click(registerBtn);

    expect(actions.registerHandle).not.toHaveBeenCalled();
  });

  it('shows limit reached message', async () => {
    render(<RegisterForm handleCount={15} />);
    // When limit reached, the button is not shown, instead an Alert is shown
    expect(screen.getByText(/maximum 15 handles allowed/i)).toBeInTheDocument();
  });

  it('disables add button if not agreed', async () => {
    render(<RegisterForm handleCount={0} />);

    const registerBtn = await screen.findByRole('button', { name: /get started/i });
    expect(registerBtn).toBeDisabled();
    fireEvent.click(registerBtn);

    expect(actions.registerHandle).not.toHaveBeenCalled();
  });

  it('shows error if registration throws an unexpected error', async () => {
    vi.mocked(actions.registerHandle).mockRejectedValue(new Error('Fatal Error'));
    
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    
    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'fatal.error' } });
    
    const registerBtn = screen.getByRole('button', { name: /^add$/i });
    fireEvent.click(registerBtn);
    
    await waitFor(() => {
      expect(screen.getByText(/fatal error/i)).toBeInTheDocument();
    });
  });

  it('shows error message when handle is already registered', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ 
      success: false, 
      error: "already_registered" 
    });
    
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    
    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'existing' } });
    
    const registerBtn = screen.getByRole('button', { name: /^add$/i });
    fireEvent.click(registerBtn);
    
    await waitFor(() => {
      expect(screen.getByText(/this handle is already registered/i)).toBeInTheDocument();
    });
  });

  it('shows generic error message when registration fails', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ 
      success: false, 
      error: "generic_failure" 
    });
    
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    
    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'error' } });
    
    const registerBtn = screen.getByRole('button', { name: /^add$/i });
    fireEvent.click(registerBtn);
    
    await waitFor(() => {
      expect(screen.getByText(/generic_failure/i)).toBeInTheDocument();
    });
  });

  it('does nothing if normalized handle is empty', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    
    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: '   ' } });
    
    const registerBtn = screen.getByRole('button', { name: /^add$/i });
    fireEvent.click(registerBtn);
    
    expect(actions.registerHandle).not.toHaveBeenCalled();
    expect(screen.queryByText(/please enter a handle/i)).not.toBeInTheDocument();
  });

  it('updates agreed state when checkbox is clicked', async () => {
    render(<RegisterForm handleCount={0} />);

    const checkbox = await screen.findByRole('checkbox');
    expect(checkbox).not.toBeChecked();

    fireEvent.click(checkbox);
    expect(checkbox).toBeChecked();
  });

  it('clears error when input changes', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: false, error: 'fail' });
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    
    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'err' } });
    const registerBtn = screen.getByRole('button', { name: /^add$/i });
    fireEvent.click(registerBtn);
    
    await waitFor(() => {
      expect(screen.getByText('fail')).toBeInTheDocument();
    });
    
    fireEvent.change(input, { target: { value: 'new' } });
    expect(screen.queryByText('fail')).not.toBeInTheDocument();
  });

  it('auto-expands on ?register=1, handles ArrowUp/Escape, and tolerates typeahead errors', async () => {
    const originalSearch = window.location.search;
    window.history.replaceState({}, '', '/?register=1');
    try {
      render(<RegisterForm handleCount={1} ledger />);

      const input = await screen.findByRole('combobox', { name: /handle/i });

      // ArrowUp wraps to the last suggestion and Enter selects it
      await act(async () => {
        fireEvent.change(input, { target: { value: 'ali' } });
      });
      await screen.findByRole('listbox');
      fireEvent.keyDown(input, { key: 'ArrowUp' });
      fireEvent.keyDown(input, { key: 'Enter' });
      expect(input).toHaveValue('alice.example.com');

      // Exact handle match suppresses suggestions
      await act(async () => {
        fireEvent.change(input, { target: { value: 'alice.bsky.social' } });
      });
      await waitFor(() => {
        expect(publicAgent.get).toHaveBeenLastCalledWith(
          'app.bsky.actor.searchActorsTypeahead',
          expect.objectContaining({ params: expect.objectContaining({ q: 'alice.bsky.social' }) })
        );
      });
      await act(async () => {});
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

      // Typeahead failure falls back gracefully
      vi.mocked(publicAgent.get).mockRejectedValueOnce(new Error('network'));
      await act(async () => {
        fireEvent.change(input, { target: { value: 'failquery' } });
      });
      await waitFor(() => {
        expect(publicAgent.get).toHaveBeenLastCalledWith(
          'app.bsky.actor.searchActorsTypeahead',
          expect.objectContaining({ params: expect.objectContaining({ q: 'failquery' }) })
        );
      });
      await act(async () => {});
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

      // Escape with no suggestions collapses the expanded form
      fireEvent.keyDown(input, { key: 'Escape' });
      expect(screen.queryByRole('combobox', { name: /handle/i })).not.toBeInTheDocument();
    } finally {
      window.history.replaceState({}, '', originalSearch || '/');
    }
  });

  it('associates the label with the combobox and wires error aria attributes', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: false, error: 'fail' });
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));

    const input = await screen.findByRole('combobox', { name: /handle/i });
    expect(screen.getByText('Handle', { selector: 'label' })).toHaveAttribute('for', input.id);
    expect(input).toHaveAttribute('aria-required', 'true');
    expect(input).toHaveAttribute('aria-invalid', 'false');

    fireEvent.change(input, { target: { value: 'err' } });
    fireEvent.click(screen.getByRole('button', { name: /^add$/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('fail');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', alert.id);
  });

  it('renders consent label with terms and privacy links that open in a new tab', async () => {
    render(<RegisterForm handleCount={0} />);

    const checkbox = await screen.findByRole('checkbox');
    expect(document.querySelector(`label[for="${checkbox.id}"]`)).not.toBeNull();

    const terms = screen.getByRole('link', { name: 'Terms' });
    expect(terms).toHaveAttribute('href', '/terms');
    expect(terms).toHaveAttribute('target', '_blank');
    expect(terms).toHaveAttribute('rel', 'noopener noreferrer');

    const privacy = screen.getByRole('link', { name: 'Privacy Policy' });
    expect(privacy).toHaveAttribute('href', '/privacy');
    expect(privacy).toHaveAttribute('target', '_blank');
    expect(privacy).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('uses the ghost Add Handle button for ledger layout and restores focus after cancel and Escape', async () => {
    render(<RegisterForm handleCount={1} ledger />);

    const toggle = screen.getByRole('button', { name: /add handle/i });
    expect(toggle).toHaveAttribute('data-variant', 'ghost');

    fireEvent.click(toggle);
    await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
    expect(screen.getByRole('button', { name: /add handle/i })).toHaveFocus();

    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.getByRole('button', { name: /add handle/i })).toHaveFocus();
  });

  it('uses the default Add Handle button for non-ledger layout', () => {
    render(<RegisterForm handleCount={1} />);
    expect(screen.getByRole('button', { name: /add handle/i })).toHaveAttribute('data-variant', 'default');
  });

  it('ignores Enter while IME composition is active', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'user.test' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', isComposing: true });
    expect(actions.registerHandle).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'ali' } });
    await screen.findByRole('listbox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', isComposing: true });
    expect(input).toHaveValue('ali');
    expect(input).toHaveAttribute('aria-activedescendant');
    expect(actions.registerHandle).not.toHaveBeenCalled();
  });

  it('debounces typeahead lookup by 250ms', async () => {
    vi.useFakeTimers();
    try {
      render(<RegisterForm handleCount={1} />);
      fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
      const input = screen.getByRole('combobox', { name: /handle/i });

      fireEvent.change(input, { target: { value: 'a' } });
      fireEvent.change(input, { target: { value: 'ali' } });
      expect(publicAgent.get).not.toHaveBeenCalled();

      await act(async () => {
        vi.advanceTimersByTime(249);
      });
      expect(publicAgent.get).not.toHaveBeenCalled();

      await act(async () => {
        vi.advanceTimersByTime(1);
      });
      expect(publicAgent.get).toHaveBeenCalledTimes(1);
      expect(publicAgent.get).toHaveBeenCalledWith(
        'app.bsky.actor.searchActorsTypeahead',
        expect.objectContaining({ params: expect.objectContaining({ q: 'ali', limit: 5 }) })
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the warning alert when the handle limit is reached', () => {
    render(<RegisterForm handleCount={15} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent(/maximum 15 handles allowed/i);
    expect(alert).toHaveClass('border-warning-border', 'bg-warning-subtle', 'text-warning-subtle-foreground');
  });

  it('omits aria-controls until a listbox is actually rendered', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });

    expect(input).not.toHaveAttribute('aria-controls');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    fireEvent.change(input, { target: { value: 'ali' } });
    const listbox = await screen.findByRole('listbox');
    expect(input).toHaveAttribute('aria-controls', listbox.id);

    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).not.toHaveAttribute('aria-controls');
  });

  it('ignores Enter when keyCode is 229 (WebKit IME composition)', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));

    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'user.test' } });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 229 });
    expect(actions.registerHandle).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: 'ali' } });
    await screen.findByRole('listbox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter', keyCode: 229 });
    expect(input).toHaveValue('ali');
    expect(actions.registerHandle).not.toHaveBeenCalled();
  });

  it('keeps suggestion options out of the tab order so Tab skips them', async () => {
    render(<RegisterForm handleCount={0} />);
    const input = await screen.findByRole('combobox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'ali' } });
    await screen.findByRole('listbox');

    const options = screen.getAllByRole('option');
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) {
      expect(option).toHaveAttribute('tabindex', '-1');
      expect(option.tabIndex).toBe(-1);
    }

    const checkbox = screen.getByRole('checkbox');
    expect(checkbox.tabIndex).toBeGreaterThanOrEqual(0);

    const focusables = Array.from(
      document.querySelectorAll<HTMLElement>('input, button, a[href], [tabindex]')
    ).filter((el) => el.tabIndex >= 0 && !el.hasAttribute('disabled'));
    const inputIndex = focusables.indexOf(input);
    expect(inputIndex).toBeGreaterThanOrEqual(0);
    // Suggestions appear in the DOM between the input and the checkbox, but are
    // excluded from the tab order, so Tab moves directly to the next control.
    expect(focusables[inputIndex + 1]).toBe(checkbox);
  });

  it('cancels pending typeahead lookup on blur and normalizes latestQuery', async () => {
    vi.useFakeTimers();
    try {
      render(<RegisterForm handleCount={1} />);
      fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
      const input = screen.getByRole('combobox', { name: /handle/i });

      fireEvent.change(input, { target: { value: 'ali' } });
      fireEvent.blur(input);
      expect(input).toHaveValue('ali.bsky.social');

      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      expect(publicAgent.get).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('ignores a stale typeahead response that resolves after blur', async () => {
    let resolveSearch!: (value: unknown) => void;
    vi.mocked(publicAgent.get).mockImplementationOnce(
      () => new Promise((resolve) => { resolveSearch = resolve; }) as any
    );
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'ali' } });
    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledTimes(1);
    });
    fireEvent.blur(input);
    expect(input).toHaveValue('ali.bsky.social');

    await act(async () => {
      resolveSearch({
        ok: true,
        status: 200,
        headers: new Headers(),
        data: { actors: [{ handle: 'alice.bsky.social' }] },
      });
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByText('@alice.bsky.social')).not.toBeInTheDocument();
  });

  it('ignores an older typeahead response that resolves after a newer query', async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    vi.mocked(publicAgent.get).mockImplementation(
      () => new Promise((resolve) => { resolvers.push(resolve); }) as any
    );
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'al' } });
    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledTimes(1);
    });
    fireEvent.change(input, { target: { value: 'ali' } });
    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledTimes(2);
    });

    await act(async () => {
      resolvers[1]({
        ok: true,
        status: 200,
        headers: new Headers(),
        data: { actors: [{ handle: 'alice.bsky.social' }] },
      });
    });
    await screen.findByRole('listbox');
    expect(screen.getByText('@alice.bsky.social')).toBeInTheDocument();

    await act(async () => {
      resolvers[0]({
        ok: true,
        status: 200,
        headers: new Headers(),
        data: { actors: [{ handle: 'stale.bsky.social' }] },
      });
    });
    expect(screen.queryByText('@stale.bsky.social')).not.toBeInTheDocument();
    expect(screen.getByText('@alice.bsky.social')).toBeInTheDocument();
  });

  it('clears stale suggestions on input change and does not refetch after selecting a suggestion', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'ali' } });
    await screen.findByRole('listbox');
    expect(publicAgent.get).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('option', { name: /alice\.bsky\.social/i }));
    expect(input).toHaveValue('alice.bsky.social');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(publicAgent.get).toHaveBeenCalledTimes(1);
  });

  it('cancels a pending typeahead lookup when the input is cleared', async () => {
    vi.useFakeTimers();
    try {
      render(<RegisterForm handleCount={1} />);
      fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
      const input = screen.getByRole('combobox', { name: /handle/i });

      fireEvent.change(input, { target: { value: 'ali' } });
      fireEvent.change(input, { target: { value: '' } });

      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      expect(publicAgent.get).not.toHaveBeenCalled();
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels a pending typeahead lookup when the form is cancelled or collapsed with Escape', async () => {
    vi.useFakeTimers();
    try {
      render(<RegisterForm handleCount={1} ledger />);
      fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
      let input = screen.getByRole('combobox', { name: /handle/i });

      fireEvent.change(input, { target: { value: 'ali' } });
      fireEvent.click(screen.getByRole('button', { name: /cancel/i }));
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      expect(publicAgent.get).not.toHaveBeenCalled();

      fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
      input = screen.getByRole('combobox', { name: /handle/i });
      fireEvent.change(input, { target: { value: 'ali' } });
      fireEvent.keyDown(input, { key: 'Escape' });
      await act(async () => {
        vi.advanceTimersByTime(300);
      });
      expect(publicAgent.get).not.toHaveBeenCalled();
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels a pending lookup and collapses the form when Escape is pressed with no visible suggestions', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'ali' } });
    await screen.findByRole('listbox');
    expect(publicAgent.get).toHaveBeenCalledTimes(1);

    // Start a new debounced lookup while the previous suggestions are still visible
    fireEvent.change(input, { target: { value: 'alice' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(publicAgent.get).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('ignores a typeahead response that resolves after Escape collapses the expanded form while a lookup is pending', async () => {
    let resolveSearch!: (value: unknown) => void;
    vi.mocked(publicAgent.get)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        data: { actors: [{ handle: 'alice.bsky.social' }] },
      } as any)
      .mockImplementationOnce(
        () => new Promise((resolve) => { resolveSearch = resolve; }) as any
      );
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'ali' } });
    await screen.findByRole('listbox');

    fireEvent.change(input, { target: { value: 'alice' } });
    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledTimes(2);
    });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await act(async () => {
      resolveSearch({
        ok: true,
        status: 200,
        headers: new Headers(),
        data: { actors: [{ handle: 'stale.bsky.social' }] },
      });
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByText('@stale.bsky.social')).not.toBeInTheDocument();
  });

  it('does not show stale suggestions when refocusing the same normalized value after blur', async () => {
    let resolveSearch!: (value: unknown) => void;
    vi.mocked(publicAgent.get).mockImplementationOnce(
      () => new Promise((resolve) => { resolveSearch = resolve; }) as any
    );
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'ali.example' } });
    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledTimes(1);
    });

    // Blur normalizes the value without changing it, then Tab/Shift+Tab refocuses the input.
    fireEvent.blur(input);
    expect(input).toHaveValue('ali.example');
    fireEvent.focus(input);

    await act(async () => {
      resolveSearch({
        ok: true,
        status: 200,
        headers: new Headers(),
        data: { actors: [{ handle: 'stale-match.example' }] },
      });
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByText('@stale-match.example')).not.toBeInTheDocument();
  });

  it('ignores a stale response and shows only the new one when the same value is re-entered after Escape', async () => {
    const resolvers: Array<(value: unknown) => void> = [];
    vi.mocked(publicAgent.get).mockImplementation(
      () => new Promise((resolve) => { resolvers.push(resolve); }) as any
    );
    render(<RegisterForm handleCount={0} />);
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'ali.example' } });
    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledTimes(1);
    });

    fireEvent.keyDown(input, { key: 'Escape' });

    // Re-enter the same value after Escape invalidated the previous lookup.
    // Clearing first mirrors a user editing the controlled input (programmatic
    // `change` with an unchanged value does not fire React's onChange).
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.change(input, { target: { value: 'ali.example' } });
    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledTimes(2);
    });

    await act(async () => {
      resolvers[0]({
        ok: true,
        status: 200,
        headers: new Headers(),
        data: { actors: [{ handle: 'stale.bsky.social' }] },
      });
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByText('@stale.bsky.social')).not.toBeInTheDocument();

    await act(async () => {
      resolvers[1]({
        ok: true,
        status: 200,
        headers: new Headers(),
        data: { actors: [{ handle: 'fresh.bsky.social' }] },
      });
    });
    await screen.findByRole('listbox');
    expect(screen.getByText('@fresh.bsky.social')).toBeInTheDocument();
    expect(screen.queryByText('@stale.bsky.social')).not.toBeInTheDocument();
  });

  it('does not show suggestions when a typeahead response resolves after Escape on the first-time form', async () => {
    let resolveSearch!: (value: unknown) => void;
    vi.mocked(publicAgent.get).mockImplementationOnce(
      () => new Promise((resolve) => { resolveSearch = resolve; }) as any
    );
    render(<RegisterForm handleCount={0} />);
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'ali' } });
    await waitFor(() => {
      expect(publicAgent.get).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    // Escape on the first-time form keeps the form open but invalidates the pending lookup
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(screen.getByRole('combobox', { name: /handle/i })).toBeInTheDocument();

    await act(async () => {
      resolveSearch({
        ok: true,
        status: 200,
        headers: new Headers(),
        data: { actors: [{ handle: 'alice.bsky.social' }] },
      });
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryByText('@alice.bsky.social')).not.toBeInTheDocument();
  });

  it('does not select a stale suggestion with Enter after the input is edited', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'ali' } });
    await screen.findByRole('listbox');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[0]).toHaveAttribute('aria-selected', 'true');

    fireEvent.change(input, { target: { value: 'bob' } });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(input).not.toHaveAttribute('aria-activedescendant');

    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    });

    await waitFor(() => {
      expect(actions.registerHandle).toHaveBeenCalledWith('bob.bsky.social');
    });
    expect(actions.registerHandle).not.toHaveBeenCalledWith('alice.bsky.social');
  });

  it('cancels a pending typeahead lookup when registration starts', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByRole('button', { name: /add handle/i }));
    const input = await screen.findByRole('combobox', { name: /handle/i });

    fireEvent.change(input, { target: { value: 'user' } });
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    });
    await waitFor(() => {
      expect(actions.registerHandle).toHaveBeenCalledWith('user.bsky.social');
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
    });
    expect(publicAgent.get).not.toHaveBeenCalled();
  });
});
