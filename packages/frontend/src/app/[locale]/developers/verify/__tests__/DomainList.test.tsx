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
    boardingUrl: 'https://alice.bsky.social/callback',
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
    expect(screen.getByText('boarding_not_configured')).toBeInTheDocument();
    expect(screen.getByText('boarding_enabled_badge')).toBeInTheDocument();

    // Open menu for first domain and toggle visibility
    await act(async () => {
      fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    });
    fireEvent.click(await screen.findByRole('switch', { name: 'list_in_directory' }));
    expect(onUpdateSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(onUpdateSettings).toHaveBeenCalledWith('alice.bsky.social', { isPublic: false });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();

    const privacyInput = screen.getByLabelText('privacy_policy_url');
    fireEvent.change(privacyInput, { target: { value: 'https://alice.example/p2' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledTimes(2));
    // Only the changed field should be sent to avoid overwriting concurrent updates.
    expect(onUpdateSettings).toHaveBeenNthCalledWith(2, 'alice.bsky.social', {
      privacyPolicyUrl: 'https://alice.example/p2',
    });
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    fireEvent.click(screen.getByLabelText('cancel_verification · alice.bsky.social'));
    await screen.findByText('withdraw_confirm');
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onWithdraw).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText('cancel_verification · app.example.com'));
    await screen.findByText('withdraw_confirm');
    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'cancel_verification' }));
    expect(onWithdraw).toHaveBeenCalledExactlyOnceWith('app.example.com');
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
    fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onUpdateSettings).not.toHaveBeenCalled();

    // Clear only termsOfServiceUrl -> sends null only for termsOfServiceUrl
    fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('terms_of_service_url'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledTimes(1));
    expect(onUpdateSettings).toHaveBeenCalledWith('alice.bsky.social', {
      termsOfServiceUrl: null,
    });
  });

  it('hides external source toggle when list_in_directory is off and requires at least one source when enabled', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    render(<DomainList domains={[sampleDomains[1]]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByLabelText('settings · app.example.com'));
    await screen.findByRole('dialog');
    expect(screen.queryByRole('switch', { name: 'app_info_external_toggle' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    const externalToggle = await screen.findByRole('switch', { name: 'app_info_external_toggle' });
    fireEvent.click(externalToggle);
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' })).toBeInTheDocument();

    // Option B: block save when external toggle is ON with 0 checkboxes checked
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(await screen.findByText('app_info_source_required')).toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json({ found: true })));
    try {
      fireEvent.click(screen.getByRole('checkbox', { name: 'at-store' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' }));
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked());
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' })).toBeChecked());
    } finally {
      fetchSpy.mockRestore();
    }
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('app.example.com', {
      isPublic: true,
      appInfoSources: ['atstore', 'tokimeki'],
    }));
  });

  it('switches from external sources back to manual when the external toggle is turned off', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[1],
      isPublic: true,
      appInfoSources: ['atstore'],
      atstoreDescriptionManaged: true,
      description: 'Current',
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByLabelText('settings · app.example.com'));
    const externalToggle = await screen.findByRole('switch', { name: 'app_info_external_toggle' });
    expect(externalToggle).toBeChecked();
    fireEvent.click(externalToggle);
    expect(screen.getByLabelText('description_label')).toHaveValue('Current');
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('app.example.com', { appInfoSources: ['manual'] }));
  });

  it.each([[200, 'app_info_not_found'], [503, 'app_info_lookup_failed']] as const)(
    'leaves the checkbox unchecked after lookup status %s', async (status, error) => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(Response.json({ found: false }, { status }));
      try {
        render(<DomainList domains={[sampleDomains[0]]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
        fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
        fireEvent.click(await screen.findByRole('switch', { name: 'app_info_external_toggle' }));
        const tokimekiCheckbox = await screen.findByRole('checkbox', { name: 'TOKIMEKI Atmosphere' });
        fireEvent.click(tokimekiCheckbox);
        expect(screen.getByRole('button', { name: 'save' })).toBeDisabled();
        await screen.findByText(error);
        expect(tokimekiCheckbox).not.toBeChecked();
        expect(screen.getByRole('button', { name: 'save' })).toBeEnabled();
        expect(onUpdateSettings).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
      }
    },
  );

  it('uses the linked at-store profile without manual import or duplicate fields', async () => {
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0], appInfoSources: ['atstore'], atstoreDescriptionManaged: true, atstoreOAuthManaged: true,
      atstoreCategorySlugs: ['apps/bluesky/moderation'], oauthClientId: 'https://alice.bsky.social/client.json',
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    expect(await screen.findByRole('checkbox', { name: 'at-store' })).toBeChecked();
    expect(screen.queryByText('atstore_load')).not.toBeInTheDocument();
    expect(screen.queryByText('manual_entry')).not.toBeInTheDocument();
    for (const field of ['description_label', 'category_label', 'oauth_client_id_label', 'privacy_policy_url', 'terms_of_service_url']) {
      expect(screen.queryByLabelText(field)).not.toBeInTheDocument();
    }
  });

  it('keeps manual OAuth and policy links available when only TOKIMEKI Atmosphere is selected', async () => {
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      appInfoSources: ['tokimeki'],
      atstoreDescriptionManaged: true,
      atstoreCategorySlugs: ['social'],
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    expect(await screen.findByRole('checkbox', { name: 'TOKIMEKI Atmosphere' })).toBeChecked();
    expect(screen.getByLabelText('oauth_client_id_label')).toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toBeInTheDocument();
    expect(screen.getByLabelText('terms_of_service_url')).toBeInTheDocument();
    expect(screen.queryByLabelText('description_label')).not.toBeInTheDocument();
  });

  it('ignores malformed legacy category values while opening boarding settings', async () => {
    const domain = { ...sampleDomains[0], appInfoSources: ['atstore'], atstoreCategorySlugs: [undefined, null, 'apps/bluesky/moderation'] } as unknown as NetAtpassportVerifyList.Domain;
    const categories = [undefined, null, { slug: 'apps' }, 'apps/bluesky/moderation'] as unknown as string[];
    render(<DomainList domains={[domain]} categories={categories} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(screen.queryByLabelText('category_label')).not.toBeInTheDocument();
    expect(screen.getByLabelText('description_label')).toBeInTheDocument();
  });

  it('confirms listing independently of an unconfigured boarding gate', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    render(<DomainList domains={sampleDomains} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByRole('button', { name: 'list_in_directory' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('app.example.com');
    expect(screen.queryByLabelText('boarding_url_label')).not.toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'make_public' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('app.example.com', { isPublic: true });
  });

  it('hides a saved at-store description but allows missing categories to be entered', async () => {
    const domain: NetAtpassportVerifyList.Domain = { ...sampleDomains[0], description: 'Imported', appInfoSources: ['atstore'], atstoreDescriptionManaged: true, atstoreCategorySlugs: [] };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    await screen.findByRole('dialog');
    expect(screen.queryByLabelText('description_label')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText('category_placeholder')).toBeEnabled();
  });

  it('keeps saved OAuth fields collapsed when reopening settings', async () => {
    const domain: NetAtpassportVerifyList.Domain = { ...sampleDomains[0], oauthClientId: 'https://alice.bsky.social/client.json' };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    const manual = await screen.findByText('manual_entry');
    expect(screen.queryByLabelText('oauth_client_id_label')).not.toBeInTheDocument();
    fireEvent.click(manual);
    expect(screen.getByLabelText('oauth_client_id_label')).toHaveValue(domain.oauthClientId);
  });

  it('requires a valid boarding URL before saving and keeps the dialog open', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    render(<DomainList domains={sampleDomains} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByLabelText('settings · app.example.com'));
    fireEvent.click(await screen.findByRole('button', { name: 'save' }));
    expect(screen.getByText('boarding_url_required')).toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();
    const input = screen.getByLabelText('boarding_url_label');
    fireEvent.change(input, { target: { value: 'https://unrelated.example/callback' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(screen.getByText('invalid_boarding_url')).toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'https://app.example.com/callback' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('app.example.com', { boardingUrl: 'https://app.example.com/callback', boardingMode: 'postmessage' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('disables an existing boarding gate using the explicit disable action', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    render(<DomainList domains={sampleDomains} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByLabelText('settings · alice.bsky.social'));
    fireEvent.click(await screen.findByRole('switch', { name: 'boarding_disable' }));
    expect(onUpdateSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', { boardingUrl: null, boardingMode: null }));
  });

  it('opens the settings dialog from the boarding configure button', async () => {
    render(<DomainList domains={sampleDomains} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    fireEvent.click(screen.getByRole('button', { name: 'boarding_configure' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent('app.example.com');
    expect(screen.getByLabelText('boarding_url_label')).toBeInTheDocument();
  });
});
