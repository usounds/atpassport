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
      const { rerender } = render(<VerifyDomainStepper {...props} isHandleVerified />);
      rerender(<VerifyDomainStepper {...props} isHandleVerified={false} />);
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
        isHandleVerified={false}
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /method_oauth/i }));
    expect(screen.getByText('oauth_verify_intro')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'verify_now' }));
    expect(onVerifyOAuth).toHaveBeenCalledWith(true, 'manual');

    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(screen.getByRole('button', { name: /method_file/i })).toBeInTheDocument();
  });

  it('disables OAuth when already verified and supports file verification flow', async () => {
    render(
      <VerifyDomainStepper
        did="did:plc:alice"
        handle="alice.bsky.social"
        isHandleVerified={true}
        onVerifyOAuth={onVerifyOAuth}
        onVerifyFile={onVerifyFile}
      />,
    );

    expect(screen.getByRole('button', { name: /method_oauth/i })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /method_file/i }));

    expect(screen.getByText('atpassport-verification: did:plc:alice')).toBeInTheDocument();
    const verifyBtn = screen.getByRole('button', { name: 'verify_now' });
    expect(verifyBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/domain_to_verify/i), { target: { value: 'app.example' } });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ found: true }));
    fireEvent.click(screen.getByRole('radio', { name: 'TOKIMEKI Atmosphere' }));
    expect(verifyBtn).toBeDisabled();
    await waitFor(() => expect(screen.getByRole('radio', { name: 'TOKIMEKI Atmosphere' })).toBeChecked());
    fetchSpy.mockRestore();
    fireEvent.click(screen.getByRole('switch', { name: /list_in_directory/i }));
    expect(verifyBtn).toBeEnabled();
    fireEvent.click(verifyBtn);

    expect(onVerifyFile).toHaveBeenCalledWith('app.example', false, 'tokimeki');
  });
});
