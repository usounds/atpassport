// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@/test/utils';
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
    expect(onVerifyOAuth).toHaveBeenCalledWith(true);

    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(screen.getByRole('button', { name: /method_file/i })).toBeInTheDocument();
  });

  it('disables OAuth when already verified and supports file verification flow', () => {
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
    fireEvent.click(screen.getByRole('checkbox', { name: /list_in_directory/i }));
    expect(verifyBtn).toBeEnabled();
    fireEvent.click(verifyBtn);

    expect(onVerifyFile).toHaveBeenCalledWith('app.example', false);
  });
});
