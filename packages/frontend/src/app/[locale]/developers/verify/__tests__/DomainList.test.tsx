// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@/test/utils';
import { DomainList } from '../DomainList';
import type { NetAtpassportVerifyList } from '@/lexicons/index';

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useLocale: () => 'en',
    useTranslations: () => (key: string) => key,
  };
});

const sampleDomains: NetAtpassportVerifyList.Domain[] = [
  {
    domain: 'alice.bsky.social',
    isPublic: true,
    method: 'oauth',
    status: 'approved',
    verifiedAt: '2026-12-01T00:00:00Z',
    privacyPolicyUrl: 'https://alice.example/privacy',
    termsOfServiceUrl: 'https://alice.example/terms',
  },
  {
    domain: 'app.example.com',
    isPublic: false,
    method: 'file',
    status: 'approved',
    verifiedAt: '2026-12-02T00:00:00Z',
  },
];

describe('DomainList', () => {
  const onWithdraw = vi.fn();
  const onUpdateSettings = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders loading and empty states', () => {
    const { rerender } = render(
      <DomainList domains={[]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} listLoading />,
    );
    expect(screen.getByText('fetching')).toBeInTheDocument();

    rerender(
      <DomainList domains={[]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} listLoading={false} />,
    );
    expect(screen.getByText('empty_domains')).toBeInTheDocument();
  });

  it('renders domain rows and supports visibility toggle, FedCM settings modal, and withdraw', async () => {
    onUpdateSettings.mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    render(
      <DomainList
        domains={sampleDomains}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    expect(screen.getByText('alice.bsky.social')).toBeInTheDocument();
    expect(screen.getByText('app.example.com')).toBeInTheDocument();
    expect(screen.getByText('method_oauth')).toBeInTheDocument();
    expect(screen.getByText('method_file')).toBeInTheDocument();

    // Open menu for first domain and toggle visibility
    await act(async () => {
      fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    });
    fireEvent.click(await screen.findByText('make_private'));
    expect(onUpdateSettings).toHaveBeenCalledWith('alice.bsky.social', { isPublic: false });

    // Open FedCM settings modal, save failing (stays open), then succeeding (closes)
    await act(async () => {
      fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    });
    fireEvent.click(await screen.findByText('fedcm_settings'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    const privacyInput = screen.getByLabelText('privacy_policy_url');
    fireEvent.change(privacyInput, { target: { value: 'https://alice.example/p2' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledTimes(2));
    // Only the changed field should be sent to avoid overwriting concurrent updates.
    expect(onUpdateSettings).toHaveBeenNthCalledWith(2, 'alice.bsky.social', {
      isPublic: true,
      privacyPolicyUrl: 'https://alice.example/p2',
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    // Open menu for second domain and withdraw
    await act(async () => {
      fireEvent.click(screen.getByLabelText('settings · app.example.com'));
    });
    fireEvent.click(await screen.findByText('cancel_verification'));
    expect(onWithdraw).toHaveBeenCalledWith('app.example.com');
  });

  it('sends null only for the cleared field and skips saving when nothing changed', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);

    render(
      <DomainList
        domains={sampleDomains}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    // Save without changing anything -> closes without calling onUpdateSettings
    await act(async () => {
      fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    });
    fireEvent.click(await screen.findByText('fedcm_settings'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onUpdateSettings).not.toHaveBeenCalled();

    // Clear only termsOfServiceUrl -> sends null only for termsOfServiceUrl
    await act(async () => {
      fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    });
    fireEvent.click(await screen.findByText('fedcm_settings'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('terms_of_service_url'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledTimes(1));
    expect(onUpdateSettings).toHaveBeenCalledWith('alice.bsky.social', {
      isPublic: true,
      termsOfServiceUrl: null,
    });
  });
});
