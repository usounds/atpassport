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
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

// Mock mantine core components to avoid transition issues
vi.mock('@mantine/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mantine/core')>();
  return {
    ...actual,
    Transition: ({ children, mounted }: any) => mounted ? children({ transition: {} }) : null,
  };
});

// Mock useDebouncedCallback to be instantaneous in tests
vi.mock('@mantine/hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@mantine/hooks')>();
  return {
    ...actual,
    useDebouncedCallback: (fn: any) => fn,
  };
});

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
    expect(screen.getByRole('textbox', { name: /handle/i })).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /get started/i })).toBeInTheDocument();
  });

  it('labels the button "Add Handle" once a handle is registered and keeps form collapsed', () => {
    render(<RegisterForm handleCount={1} />);
    expect(screen.getByRole('button', { name: /add handle/i })).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: /handle/i })).not.toBeInTheDocument();
  });

  it('strips leading @ and lowercases input while typing, and normalizes on blur', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByText(/add handle/i));

    const input = await screen.findByRole('textbox', { name: /handle/i });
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
    
    fireEvent.click(screen.getByText(/add handle/i));
    const input = await screen.findByRole('textbox', { name: /handle/i });
    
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
    fireEvent.click(screen.getByText(/add handle/i));

    const input = await screen.findByRole('textbox', { name: /handle/i });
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

    expect(screen.getByText('Alice')).toBeInTheDocument();
    expect(screen.getByText('@alice.bsky.social')).toBeInTheDocument();
    expect(screen.getByText('@alice.example.com')).toBeInTheDocument();

    // Selecting a suggestion fills the handle and hides the list
    fireEvent.click(screen.getByRole('option', { name: /alice\.bsky\.social/i }));
    expect(input).toHaveValue('alice.bsky.social');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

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
    fireEvent.click(screen.getByText(/add handle/i));

    const input = await screen.findByRole('textbox', { name: /handle/i });
    await act(async () => {
      fireEvent.change(input, { target: { value: 'err' } });
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

    await act(async () => {
      fireEvent.change(input, { target: { value: 'ali' } });
    });
    await screen.findByRole('listbox');

    await act(async () => {
      fireEvent.change(input, { target: { value: '' } });
    });
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('collapses inline form and resets state when Cancel is clicked', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByText(/add handle/i));

    const input = await screen.findByRole('textbox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'something' } });

    fireEvent.click(screen.getByRole('button', { name: /cancel/i }));

    expect(screen.queryByRole('textbox', { name: /handle/i })).not.toBeInTheDocument();

    // Re-open to check if state was reset
    fireEvent.click(screen.getByText(/add handle/i));
    const newInput = await screen.findByRole('textbox', { name: /handle/i });
    expect(newInput).toHaveValue('');
  });

  it('normalizes handles correctly (appends .bsky.social if no dot)', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });
    render(<RegisterForm handleCount={1} />);
    
    fireEvent.click(screen.getByText(/add handle/i));
    const input = await screen.findByRole('textbox', { name: /handle/i });
    
    fireEvent.change(input, { target: { value: 'user' } });
    
    const registerBtn = screen.getByText(/^add$/i);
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
    fireEvent.click(screen.getByText(/add handle/i));

    await screen.findByRole('textbox', { name: /handle/i });
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('calls initializeSession once before registerHandle when add button is clicked and agreed', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });

    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('textbox', { name: /handle/i });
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

    const input = await screen.findByRole('textbox', { name: /handle/i });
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

    const input = await screen.findByRole('textbox', { name: /handle/i });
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

    const input = await screen.findByRole('textbox', { name: /handle/i });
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

    const input = await screen.findByRole('textbox', { name: /handle/i });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.click(await screen.findByRole('checkbox'));

    expect(screen.getByRole('button', { name: /get started/i })).toBeDisabled();
  });

  it('shows an error when submitting with Enter while handle is empty', async () => {
    vi.mocked(actions.registerHandle).mockResolvedValue({ success: true });
    render(<RegisterForm handleCount={0} />);

    const input = await screen.findByRole('textbox', { name: /handle/i });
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

    const input = await screen.findByRole('textbox', { name: /handle/i });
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

      const input = await screen.findByRole('textbox', { name: /handle/i });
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

    const input = await screen.findByRole('textbox', { name: /handle/i });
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
    fireEvent.click(screen.getByText(/add handle/i));
    
    const input = await screen.findByRole('textbox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'fatal.error' } });
    
    const registerBtn = screen.getByText(/^add$/i);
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
    fireEvent.click(screen.getByText(/add handle/i));
    
    const input = await screen.findByRole('textbox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'existing' } });
    
    const registerBtn = screen.getByText(/^add$/i);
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
    fireEvent.click(screen.getByText(/add handle/i));
    
    const input = await screen.findByRole('textbox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'error' } });
    
    const registerBtn = screen.getByText(/^add$/i);
    fireEvent.click(registerBtn);
    
    await waitFor(() => {
      expect(screen.getByText(/generic_failure/i)).toBeInTheDocument();
    });
  });

  it('does nothing if normalized handle is empty', async () => {
    render(<RegisterForm handleCount={1} />);
    fireEvent.click(screen.getByText(/add handle/i));
    
    const input = await screen.findByRole('textbox', { name: /handle/i });
    fireEvent.change(input, { target: { value: '   ' } });
    
    const registerBtn = screen.getByText(/^add$/i);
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
    fireEvent.click(screen.getByText(/add handle/i));
    
    const input = await screen.findByRole('textbox', { name: /handle/i });
    fireEvent.change(input, { target: { value: 'err' } });
    const registerBtn = screen.getByText(/^add$/i);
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

      const input = await screen.findByRole('textbox', { name: /handle/i });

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
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

      // Typeahead failure falls back gracefully
      vi.mocked(publicAgent.get).mockRejectedValueOnce(new Error('network'));
      await act(async () => {
        fireEvent.change(input, { target: { value: 'failquery' } });
      });
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

      // Escape with no suggestions collapses the expanded form
      fireEvent.keyDown(input, { key: 'Escape' });
      expect(screen.queryByRole('textbox', { name: /handle/i })).not.toBeInTheDocument();
    } finally {
      window.history.replaceState({}, '', originalSearch || '/');
    }
  });
});
