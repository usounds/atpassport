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

    fireEvent.click(screen.getByRole('button', { name: 'verify_now' }));
    expect(onVerifyOAuth).toHaveBeenCalledWith('alice.bsky.social', true, ['manual']);

    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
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
    const verify = screen.getByRole('button', { name: 'verify_now' });
    expect(verify).toBeDisabled();
    fireEvent.change(domain, { target: { value: 'fakealice.bsky.social' } });
    expect(verify).toBeDisabled();
    fireEvent.change(domain, { target: { value: 'preview.alice.bsky.social' } });
    expect(verify).toBeEnabled();
    fireEvent.click(verify);
    expect(onVerifyOAuth).toHaveBeenCalledWith('preview.alice.bsky.social', true, ['manual']);
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    fireEvent.click(screen.getByRole('button', { name: /method_file/i }));

    expect(screen.getByText('atpassport-verification: did:plc:alice')).toBeInTheDocument();
    const verifyBtn = screen.getByRole('button', { name: 'verify_now' });
    expect(verifyBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });
    fireEvent.click(screen.getByRole('switch', { name: 'app_info_external_toggle' }));
    // Option B: require at least one checkbox when external toggle is ON
    fireEvent.click(verifyBtn);
    expect(await screen.findByText('app_info_source_required')).toBeInTheDocument();
    expect(onVerifyFile).not.toHaveBeenCalled();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json({ found: true })));
    try {
      fireEvent.click(screen.getByRole('checkbox', { name: 'AT Store' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' }));
      expect(verifyBtn).toBeDisabled();
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'AT Store' })).toBeChecked());
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' })).toBeChecked());
    } finally {
      fetchSpy.mockRestore();
    }
    expect(verifyBtn).toBeEnabled();
    fireEvent.click(verifyBtn);

    expect(onVerifyFile).toHaveBeenCalledWith('app.example', true, ['atstore', 'tokimeki']);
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
    expect(screen.getByRole('switch', { name: 'list_in_directory' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'app_info_external_toggle' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'cancel' })).toBeDisabled();
  });
});
