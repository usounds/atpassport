// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/utils';
import { VerifyDomainStepper } from '../VerifyDomainStepper';

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => {
      const fn = (key: string) => key;
      fn.rich = (key: string) => key;
      return fn;
    },
  };
});

describe('VerifyDomainStepper', () => {
  const onVerifyOAuth = vi.fn();
  const onVerifyFile = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('changes verification state without conflicting padding styles', () => {
    const props = { did: 'did:plc:alice', handle: 'alice.bsky.social', onVerifyOAuth, onVerifyFile };
    const spy = vi.spyOn(console, 'error');
    try {
      const { rerender } = render(<VerifyDomainStepper {...props} registeredDomains={["alice.bsky.social"]} />);
      rerender(<VerifyDomainStepper {...props} registeredDomains={[]} />);
      expect(screen.getByRole('button', { name: /method_oauth/i })).toBeEnabled();
      expect(spy.mock.calls.flat().join(' ')).not.toContain('conflicting property');
    } finally {
      spy.mockRestore();
    }
  });

  it('supports OAuth verification and going back', () => {
    render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        registeredDomains={[]}
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /method_oauth/i }));
    expect(screen.getByText('oauth_verify_intro')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    expect(onVerifyOAuth).toHaveBeenCalledWith('alice.bsky.social', true, ['manual']);

    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    expect(screen.getByRole('button', { name: /method_file/i })).toBeInTheDocument();
  });

  it('allows subdomains when the parent is verified and supports file verification flow', async () => {
    render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        registeredDomains={["alice.bsky.social"]}
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /method_oauth/i }));
    const domain = screen.getByLabelText(/domain_to_verify/i);
    const verify = screen.getByRole('button', { name: 'next_step' });
    expect(verify).toBeDisabled();
    fireEvent.change(domain, { target: { value: 'fakealice.bsky.social' } });
    expect(verify).toBeDisabled();
    fireEvent.change(domain, { target: { value: 'preview.alice.bsky.social' } });
    expect(verify).toBeEnabled();
    fireEvent.click(verify);
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    expect(onVerifyOAuth).toHaveBeenCalledWith('preview.alice.bsky.social', true, ['manual']);
    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    fireEvent.click(screen.getByRole('button', { name: /method_file/i }));

    expect(screen.getByText('atpassport-verification: did:plc:alice')).toBeInTheDocument();
    const verifyBtn = screen.getByRole('button', { name: 'next_step' });
    expect(verifyBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });
    fireEvent.click(verifyBtn);
    fireEvent.click(screen.getByRole('switch', { name: 'app_info_external_toggle' }));
    // Option B: require at least one checkbox when external toggle is ON
    const infoNext = screen.getByRole('button', { name: 'next_step' });
    fireEvent.click(infoNext);
    expect(await screen.findByText('app_info_source_required')).toBeInTheDocument();
    expect(onVerifyFile).not.toHaveBeenCalled();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json({ found: true })));
    try {
      fireEvent.click(screen.getByRole('checkbox', { name: 'at-store' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'source_tokimeki' }));
      expect(infoNext).toBeDisabled();
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked());
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'source_tokimeki' })).toBeChecked());
    } finally {
      fetchSpy.mockRestore();
    }
    expect(infoNext).toBeEnabled();
    fireEvent.click(infoNext);
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));

    expect(onVerifyFile).toHaveBeenCalledWith('app.example', true, ['atstore', 'tokimeki']);
  });

  it('shows the DNS TXT record and registers using DNS verification', () => {
    render(<VerifyDomainStepper did="did:plc:alice" handle="alice.bsky.social"
      onVerifyOAuth={onVerifyOAuth} onVerifyFile={onVerifyFile} />);
    fireEvent.click(screen.getByRole('button', { name: /method_dns/i }));
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });
    expect(screen.getByLabelText('dns_record_name')).toHaveValue('_atpassport.app.example');
    expect(screen.getByLabelText('dns_record_value')).toHaveValue('"did=did:plc:alice"');
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    expect(onVerifyFile).toHaveBeenCalledExactlyOnceWith('app.example', true, ['manual'], undefined, 'dns');
  });

  it('validates a direct sign-in URL and includes it in registration', () => {
    render(<VerifyDomainStepper did="did:plc:alice" handle="alice.bsky.social"
      onVerifyOAuth={onVerifyOAuth} onVerifyFile={onVerifyFile} />);
    fireEvent.click(screen.getByRole('button', { name: /method_oauth/i }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    const toggle = screen.getByRole('switch', { name: 'boarding_enable_toggle' });
    expect(toggle).not.toBeChecked();
    fireEvent.click(toggle);
    const input = screen.getByLabelText(/boarding_url_label/i);
    const submit = screen.getByRole('button', { name: 'next_step' });
    fireEvent.click(submit);
    expect(screen.getByText('boarding_url_required')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'https://evil.example/callback' } });
    fireEvent.click(submit);
    expect(screen.getByText('invalid_boarding_url')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'https://dev.alice.bsky.social/callback?iss=bad' } });
    fireEvent.click(submit);
    expect(screen.getByText('invalid_boarding_url')).toBeInTheDocument();
    expect(onVerifyOAuth).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'https://dev.alice.bsky.social/callback' } });
    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    expect(screen.getByLabelText(/boarding_url_label/i)).toHaveValue('dev.alice.bsky.social/callback');
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    expect(onVerifyOAuth).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', true, ['manual'], 'https://dev.alice.bsky.social/callback');
  });

  it.each([
    ['file', /method_file/i],
    ['dns', /method_dns/i],
  ] as const)('accepts subdomain direct sign-in URLs for %s verification', (method, methodLabel) => {
    render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: methodLabel }));
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('switch', { name: 'boarding_enable_toggle' }));
    fireEvent.change(screen.getByLabelText(/boarding_url_label/i), { target: { value: 'api.app.example/callback' } });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    expect(screen.queryByText('invalid_boarding_url')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));

    if (method === 'dns') {
      expect(onVerifyFile).toHaveBeenCalledExactlyOnceWith(
        'app.example',
        true,
        ['manual'],
        'https://api.app.example/callback',
        'dns',
      );
    } else {
      expect(onVerifyFile).toHaveBeenCalledExactlyOnceWith(
        'app.example',
        true,
        ['manual'],
        'https://api.app.example/callback',
      );
    }
  });

  it('disables domain input, directory switch, external source selector, and cancel button while loading', () => {
    const props = {
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      registeredDomains: [],
      onVerifyOAuth,
      onVerifyFile,
    };
    const { rerender } = render(<VerifyDomainStepper {...props} loading={false} />);
    fireEvent.click(screen.getByRole('button', { name: /method_oauth/i }));

    rerender(<VerifyDomainStepper {...props} loading />);
    expect(screen.getByLabelText(/domain_to_verify/i)).toBeDisabled();
    rerender(<VerifyDomainStepper {...props} loading={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    rerender(<VerifyDomainStepper {...props} loading />);
    expect(screen.getByRole('switch', { name: 'list_in_directory' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'app_info_external_toggle' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'go_back' })).toBeDisabled();
  });
});
