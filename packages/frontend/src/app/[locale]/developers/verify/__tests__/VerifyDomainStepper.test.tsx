// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@/test/utils';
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

const LONG_DOMAIN_BASE = `${'a'.repeat(63)}.${'b'.repeat(63)}.${'c'.repeat(63)}.`;
const LONG_DOMAIN_SUFFIX = '.example';

function domainOfLength(length: number): string {
  const remaining = length - LONG_DOMAIN_BASE.length - LONG_DOMAIN_SUFFIX.length;
  return `${LONG_DOMAIN_BASE}${'d'.repeat(remaining)}${LONG_DOMAIN_SUFFIX}`;
}

async function settlePromises() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

describe('VerifyDomainStepper', () => {
  const onVerifyOAuth = vi.fn();
  const onVerifyFile = vi.fn();
  const writeText = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    writeText.mockReset();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText },
    });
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
    expect(screen.getByRole('button', { name: /method_oauth/i })).toHaveAttribute('aria-pressed', 'true');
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
    expect(screen.getByText('already_verified_message')).toBeInTheDocument();
    expect(verify).toBeDisabled();
    fireEvent.change(domain, { target: { value: 'fakealice.bsky.social' } });
    expect(screen.getByText('invalid_domain_format')).toBeInTheDocument();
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
    expect(screen.getByRole('heading', { name: 'step_app_info' })).toBeInTheDocument();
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
    expect(input).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'boarding_section' })).toBeInTheDocument();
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

  it('validates DNS 241 length, other methods 253 length, and duplicate registrations', () => {
    render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        registeredDomains={['alice.bsky.social']}
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /method_file/i }));
    const domainInput = screen.getByLabelText(/domain_to_verify/i);
    const domain253 = domainOfLength(253);
    expect(domain253).toHaveLength(253);
    fireEvent.change(domainInput, { target: { value: domain253 } });
    expect(screen.queryByText('invalid_domain_format')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'next_step' })).toBeEnabled();

    fireEvent.change(domainInput, { target: { value: domainOfLength(254) } });
    expect(screen.getByText('invalid_domain_format')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'next_step' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: /method_dns/i }));
    const dnsInput = screen.getByLabelText(/domain_to_verify/i);
    fireEvent.change(dnsInput, { target: { value: domainOfLength(242) } });
    expect(screen.getByText('invalid_domain_format')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'next_step' })).toBeDisabled();

    fireEvent.change(dnsInput, { target: { value: domainOfLength(241) } });
    expect(screen.queryByText('invalid_domain_format')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'next_step' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /method_oauth/i }));
    expect(screen.getByText('already_verified_message')).toBeInTheDocument();
    const oauthInput = screen.getByLabelText(/domain_to_verify/i);
    fireEvent.change(oauthInput, { target: { value: 'other.example' } });
    expect(screen.getByText('invalid_domain_format')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'next_step' })).toBeDisabled();
  });

  it('moves focus to the next heading and keeps the public direct-login shortcut and validation', () => {
    render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );

    expect(document.activeElement).toBe(document.body);
    expect(screen.getByRole('button', { name: 'step_verify' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'step_app_info' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'boarding_section' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: /method_file/i }));
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));

    expect(screen.getByRole('heading', { name: 'step_app_info' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'step_app_info' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'step_verify' })).toBeEnabled();

    // Direct login shortcut from step 1 and step 0.
    fireEvent.click(screen.getByRole('button', { name: 'boarding_section' }));
    expect(screen.getByRole('heading', { name: 'boarding_section' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'step_app_info' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'step_verify' }));
    expect(screen.getByRole('heading', { name: 'step_verify' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'boarding_section' }));
    expect(screen.getByRole('heading', { name: 'boarding_section' })).toHaveFocus();

    fireEvent.click(screen.getByRole('switch', { name: 'boarding_enable_toggle' }));
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    expect(screen.getByText('boarding_url_required')).toBeInTheDocument();
    expect(screen.getByLabelText(/boarding_url_label/i)).toHaveFocus();
    expect(screen.getByRole('heading', { name: 'boarding_section' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/boarding_url_label/i), { target: { value: 'dev.app.example/callback' } });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    expect(screen.getByRole('heading', { name: 'registration_review' })).toHaveFocus();
    expect(screen.getByText('registration_review')).toBeInTheDocument();
    expect(screen.getByText('https://dev.app.example/callback')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    expect(onVerifyFile).toHaveBeenCalledExactlyOnceWith(
      'app.example',
      true,
      ['manual'],
      'https://dev.app.example/callback',
    );

    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    expect(screen.getByRole('heading', { name: 'boarding_section' })).toHaveFocus();
  });

  it('routes private registration directly to review and disables the direct-login step', () => {
    render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /method_file/i }));
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    expect(screen.queryByRole('switch', { name: 'list_in_directory' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: 'boarding_section' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    expect(screen.getByRole('heading', { name: 'registration_review' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'boarding_section' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'step_verify' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'step_app_info' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'go_back' }));
    expect(screen.getByRole('heading', { name: 'step_app_info' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'boarding_section' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'step_verify' }));
    expect(screen.getByRole('heading', { name: 'step_verify' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'boarding_section' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'step_app_info' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    expect(screen.getByRole('heading', { name: 'step_app_info' })).toHaveFocus();
    expect(screen.getByRole('button', { name: 'boarding_section' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    expect(screen.getByRole('heading', { name: 'registration_review' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'register_app' }));
    expect(onVerifyFile).toHaveBeenCalledExactlyOnceWith('app.example', false, ['manual']);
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
    expect(screen.getByRole('button', { name: 'step_verify' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'boarding_section' })).toBeDisabled();
    expect(screen.getByRole('button', { name: /method_oauth/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'next_step' })).toBeDisabled();
    rerender(<VerifyDomainStepper {...props} loading={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    rerender(<VerifyDomainStepper {...props} loading />);
    expect(screen.getByRole('switch', { name: 'list_in_directory' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'app_info_external_toggle' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'go_back' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'step_verify' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'boarding_section' })).toBeDisabled();
  });

  it('copies DNS records with success, failure, retry, value change, and two-second reset', async () => {
    vi.useFakeTimers();
    try {
      render(
        <VerifyDomainStepper
          did="did:plc:alice"
          handle="alice.bsky.social"
          onVerifyOAuth={onVerifyOAuth}
          onVerifyFile={onVerifyFile}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /method_dns/i }));
      const domainInput = screen.getByLabelText(/domain_to_verify/i);
      fireEvent.change(domainInput, { target: { value: 'app.example' } });

      const nameCopy = screen.getByRole('button', { name: 'dns_record_name · copy' });
      const valueCopy = screen.getByRole('button', { name: 'dns_record_value · copy' });

      writeText.mockResolvedValueOnce(undefined);
      fireEvent.click(nameCopy);
      await settlePromises();
      expect(writeText).toHaveBeenLastCalledWith('_atpassport.app.example');
      expect(nameCopy).toHaveAttribute('aria-label', 'dns_record_name · copied');
      expect(screen.getAllByRole('status').some((node) => node.textContent === 'copied')).toBe(true);

      act(() => { vi.advanceTimersByTime(1999); });
      expect(nameCopy).toHaveAttribute('aria-label', 'dns_record_name · copied');
      act(() => { vi.advanceTimersByTime(1); });
      expect(nameCopy).toHaveAttribute('aria-label', 'dns_record_name · copy');
      expect(screen.getAllByRole('status').every((node) => node.textContent === '')).toBe(true);

      writeText.mockRejectedValueOnce(new Error('denied'));
      fireEvent.click(valueCopy);
      await settlePromises();
      expect(writeText).toHaveBeenLastCalledWith('"did=did:plc:alice"');
      expect(valueCopy).toHaveAttribute('aria-label', 'dns_record_value · copy');
      expect(screen.getAllByRole('status').every((node) => node.textContent === '')).toBe(true);
      expect(screen.getByLabelText('dns_record_value')).toHaveValue('"did=did:plc:alice"');

      // Retrying discards the earlier timer.
      writeText.mockResolvedValueOnce(undefined);
      fireEvent.click(nameCopy);
      await settlePromises();
      act(() => { vi.advanceTimersByTime(1500); });
      writeText.mockResolvedValueOnce(undefined);
      fireEvent.click(nameCopy);
      await settlePromises();
      act(() => { vi.advanceTimersByTime(1000); });
      expect(nameCopy).toHaveAttribute('aria-label', 'dns_record_name · copied');
      act(() => { vi.advanceTimersByTime(1000); });
      expect(nameCopy).toHaveAttribute('aria-label', 'dns_record_name · copy');

      // Changing the source value resets copied immediately.
      writeText.mockResolvedValueOnce(undefined);
      fireEvent.click(nameCopy);
      await settlePromises();
      expect(nameCopy).toHaveAttribute('aria-label', 'dns_record_name · copied');
      fireEvent.change(domainInput, { target: { value: 'other.example' } });
      expect(screen.getByRole('button', { name: 'dns_record_name · copy' })).toHaveAttribute(
        'aria-label',
        'dns_record_name · copy',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('copies the exact file content and resets after two seconds', async () => {
    vi.useFakeTimers();
    try {
      writeText.mockResolvedValueOnce(undefined);
      render(
        <VerifyDomainStepper
          did="did:plc:alice"
          handle="alice.bsky.social"
          onVerifyOAuth={onVerifyOAuth}
          onVerifyFile={onVerifyFile}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /method_file/i }));
      fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });

      const code = screen.getByText('atpassport-verification: did:plc:alice');
      expect(code.tagName).toBe('CODE');
      const copyButton = screen.getByRole('button', { name: 'file_content_label · copy' });
      fireEvent.click(copyButton);
      await settlePromises();
      expect(writeText).toHaveBeenCalledExactlyOnceWith('atpassport-verification: did:plc:alice');
      expect(copyButton).toHaveAttribute('aria-label', 'file_content_label · copied');
      expect(screen.getAllByRole('status').some((node) => node.textContent === 'copied')).toBe(true);

      act(() => { vi.advanceTimersByTime(2000); });
      expect(copyButton).toHaveAttribute('aria-label', 'file_content_label · copy');
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows data-focus-ring only for keyboard-initiated transitions and clears it on pointer input or blur', () => {
    const { container } = render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );
    const root = container.firstElementChild as HTMLElement;

    fireEvent.click(screen.getByRole('button', { name: /method_file/i }));
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });

    // Keyboard input followed by a pointer click (detail: 1): focus moves, no ring.
    const pointerNext = screen.getByRole('button', { name: 'next_step' });
    fireEvent.pointerDown(pointerNext);
    fireEvent.click(pointerNext, { detail: 1 });
    const appInfoHeading = screen.getByRole('heading', { name: 'step_app_info' });
    expect(appInfoHeading).toHaveFocus();
    expect(appInfoHeading).not.toHaveAttribute('data-focus-ring');

    // Keyboard Enter on "go back" (detail: 0): ring is shown on the target heading.
    const backButton = screen.getByRole('button', { name: 'go_back' });
    fireEvent.keyDown(backButton, { key: 'Enter' });
    fireEvent.click(backButton, { detail: 0 });
    const verifyHeading = screen.getByRole('heading', { name: 'step_verify' });
    expect(verifyHeading).toHaveFocus();
    expect(verifyHeading).toHaveAttribute('data-focus-ring', 'visible');

    // Any pointer input clears the ring immediately without moving focus away.
    fireEvent.pointerDown(root);
    expect(verifyHeading).not.toHaveAttribute('data-focus-ring');
    expect(verifyHeading).toHaveFocus();

    // Keyboard Space on "next step" (detail: 0): ring is shown on the target heading.
    const keyboardNext = screen.getByRole('button', { name: 'next_step' });
    fireEvent.keyDown(keyboardNext, { key: ' ' });
    fireEvent.click(keyboardNext, { detail: 0 });
    const nextHeading = screen.getByRole('heading', { name: 'step_app_info' });
    expect(nextHeading).toHaveFocus();
    expect(nextHeading).toHaveAttribute('data-focus-ring', 'visible');

    // Blur clears the ring.
    fireEvent.focusOut(nextHeading);
    expect(nextHeading).not.toHaveAttribute('data-focus-ring');
  });

  it('calls scrollIntoView with scroll-mt-24 only when the focused heading is out of view', () => {
    const scrollIntoView = vi.fn();
    const originalScrollIntoView = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView');
    const rectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoView,
    });

    const makeRect = (top: number, height: number) => ({
      top,
      bottom: top + height,
      height,
      left: 0,
      right: 0,
      width: 0,
      x: 0,
      y: top,
      toJSON: () => ({}),
    }) as DOMRect;

    const mountAndAdvance = () => {
      const view = render(
        <VerifyDomainStepper
          did="did:plc:alice"
          handle="alice.bsky.social"
          onVerifyOAuth={onVerifyOAuth}
          onVerifyFile={onVerifyFile}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: /method_file/i }));
      fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });
      fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
      return view;
    };

    try {
      const cases: Array<{ label: string; expectScroll: boolean; top: number }> = [
        { label: 'above the anchor', expectScroll: true, top: 24 },
        { label: 'below the viewport', expectScroll: true, top: window.innerHeight + 12 },
        { label: 'inside the viewport', expectScroll: false, top: 200 },
      ];

      for (const testCase of cases) {
        scrollIntoView.mockClear();
        rectSpy.mockReturnValue(makeRect(testCase.top, 30));
        const view = mountAndAdvance();
        const heading = screen.getByRole('heading', { name: 'step_app_info' });
        expect(heading).toHaveClass('scroll-mt-24');
        expect(heading).toHaveFocus();
        if (testCase.expectScroll) {
          expect(scrollIntoView).toHaveBeenCalledTimes(1);
          expect(scrollIntoView).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
        } else {
          expect(scrollIntoView).not.toHaveBeenCalled();
        }
        view.unmount();
      }
    } finally {
      rectSpy.mockRestore();
      if (originalScrollIntoView) {
        Object.defineProperty(Element.prototype, 'scrollIntoView', originalScrollIntoView);
      } else {
        delete (Element.prototype as Partial<Element>).scrollIntoView;
      }
    }
  });

  it('marks steps upcoming after a shortcut and skipped for private registration review', () => {
    const stepButton = (name: 'step_verify' | 'step_app_info' | 'boarding_section') =>
      screen.getByRole('button', { name });

    const first = render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );

    expect(stepButton('step_verify')).toHaveAttribute('data-step-state', 'current');
    expect(stepButton('step_app_info')).toHaveAttribute('data-step-state', 'upcoming');
    expect(stepButton('boarding_section')).toHaveAttribute('data-step-state', 'upcoming');

    // Shortcut from the initial state: Step 0 / Step 1 stay upcoming (no completion mark).
    fireEvent.click(stepButton('boarding_section'));
    expect(stepButton('boarding_section')).toHaveAttribute('data-step-state', 'current');
    expect(stepButton('step_verify')).toHaveAttribute('data-step-state', 'upcoming');
    expect(stepButton('step_app_info')).toHaveAttribute('data-step-state', 'upcoming');
    expect(stepButton('step_verify').querySelector('svg')).toBeNull();
    expect(stepButton('step_app_info').querySelector('svg')).toBeNull();
    first.unmount();

    render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /method_file/i }));
    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });
    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));

    expect(stepButton('step_verify')).toHaveAttribute('data-step-state', 'completed');
    expect(stepButton('step_app_info')).toHaveAttribute('data-step-state', 'current');

    // Private registration: Step 2 becomes skipped and disabled, then review keeps Step 0/1 completed.
    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    expect(stepButton('boarding_section')).toHaveAttribute('data-step-state', 'skipped');
    expect(stepButton('boarding_section')).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'next_step' }));
    expect(screen.getByRole('heading', { name: 'registration_review' })).toHaveFocus();
    expect(stepButton('step_verify')).toHaveAttribute('data-step-state', 'completed');
    expect(stepButton('step_app_info')).toHaveAttribute('data-step-state', 'completed');
    expect(stepButton('boarding_section')).toHaveAttribute('data-step-state', 'skipped');
    expect(stepButton('boarding_section')).toBeDisabled();
  });

  it('overrides Button sizing/wrapping and applies exclusive disabled opacity classes', () => {
    const props = {
      did: 'did:plc:alice',
      handle: 'alice.bsky.social',
      registeredDomains: [],
      onVerifyOAuth,
      onVerifyFile,
    };
    const stepButtons = () => [
      screen.getByRole('button', { name: 'step_verify' }),
      screen.getByRole('button', { name: 'step_app_info' }),
      screen.getByRole('button', { name: 'boarding_section' }),
    ];

    const { rerender } = render(<VerifyDomainStepper {...props} loading={false} />);

    // Normal disabled state (loading={false}): disabled:opacity-100 only.
    for (const button of stepButtons()) {
      expect(button).toHaveClass('h-auto');
      expect(button).toHaveClass('whitespace-normal');
      expect(button).not.toHaveClass('h-9');
      expect(button).not.toHaveClass('whitespace-nowrap');
      expect(button).toHaveClass('disabled:opacity-100');
      expect(button).not.toHaveClass('disabled:opacity-50');
      expect(button).not.toHaveClass('disabled:opacity-60');
      expect(button).not.toHaveClass('opacity-60');
    }
    expect(screen.getByRole('button', { name: 'step_verify' })).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('button', { name: 'step_app_info' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'boarding_section' })).toBeEnabled();

    // Loading state (loading={true}): disabled:opacity-60 only on all step buttons.
    rerender(<VerifyDomainStepper {...props} loading />);
    for (const button of stepButtons()) {
      expect(button).toBeDisabled();
      expect(button).toHaveClass('h-auto');
      expect(button).toHaveClass('whitespace-normal');
      expect(button).toHaveClass('disabled:opacity-60');
      expect(button).not.toHaveClass('disabled:opacity-100');
      expect(button).not.toHaveClass('disabled:opacity-50');
    }
    expect(screen.getByRole('button', { name: 'step_verify' })).toHaveAttribute('aria-current', 'step');
  });
});
