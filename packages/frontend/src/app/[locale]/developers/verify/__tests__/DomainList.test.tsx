// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@/test/utils';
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

  it('selects the first domain inline, switches domains from the sidebar, supports diff-only saves and withdraw', async () => {
    onUpdateSettings.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    render(
      <DomainList
        domains={sampleDomains}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    const nav = within(screen.getByRole('navigation', { name: 'dashboard_tab' }));
    const aliceBtn = nav.getByRole('button', { name: /alice\.bsky\.social/ });
    const appBtn = nav.getByRole('button', { name: /app\.example\.com/ });
    expect(aliceBtn).toHaveAttribute('aria-current', 'true');
    expect(appBtn).not.toHaveAttribute('aria-current');
    expect(nav.getByText('boarding_not_configured_badge')).toBeInTheDocument();
    expect(nav.getByText('boarding_enabled_badge')).toBeInTheDocument();

    // First domain settings are already inline without a modal
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    expect(onUpdateSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(onUpdateSettings).toHaveBeenCalledWith('alice.bsky.social', { isPublic: false });

    const privacyInput = screen.getByLabelText('privacy_policy_url');
    fireEvent.change(privacyInput, { target: { value: 'https://alice.example/p2' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledTimes(2));
    expect(onUpdateSettings).toHaveBeenNthCalledWith(2, 'alice.bsky.social', {
      isPublic: false,
      privacyPolicyUrl: 'https://alice.example/p2',
    });

    // Reset button reverts unsaved edits
    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('https://alice.example/privacy');

    // Withdraw confirmation modal
    fireEvent.click(screen.getByLabelText('cancel_verification · alice.bsky.social'));
    await screen.findByText('withdraw_confirm');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onWithdraw).not.toHaveBeenCalled();

    // Switch sidebar selection to second domain
    fireEvent.click(appBtn);
    expect(appBtn).toHaveAttribute('aria-current', 'true');
    fireEvent.click(screen.getByLabelText('cancel_verification · app.example.com'));
    await screen.findByText('withdraw_confirm');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'cancel_verification' }));
    expect(onWithdraw).toHaveBeenCalledExactlyOnceWith('app.example.com');
  });

  it('sends null only for the cleared field and skips saving when nothing changed', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);

    render(
      <DomainList
        domains={[sampleDomains[0]]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    // Save without changing anything -> does not call onUpdateSettings
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(onUpdateSettings).not.toHaveBeenCalled();

    // Clear only termsOfServiceUrl -> sends null only for termsOfServiceUrl
    fireEvent.change(screen.getByLabelText('terms_of_service_url'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledTimes(1));
    expect(onUpdateSettings).toHaveBeenCalledWith('alice.bsky.social', {
      termsOfServiceUrl: null,
    });
  });

  it('hides manual description and category whenever external toggle is ON, even with zero sources checked', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    render(<DomainList domains={[sampleDomains[1]]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.queryByRole('switch', { name: 'app_info_external_toggle' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    expect(screen.getByLabelText('description_label')).toBeInTheDocument();
    const externalToggle = await screen.findByRole('switch', { name: 'app_info_external_toggle' });
    fireEvent.click(externalToggle);
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' })).toBeInTheDocument();
    expect(screen.queryByLabelText('description_label')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('category_placeholder')).not.toBeInTheDocument();

    // Option B: block save when external toggle is ON with 0 checkboxes checked
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(await screen.findByText('app_info_source_required')).toBeInTheDocument();
    expect(screen.queryByLabelText('description_label')).not.toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json({ found: true, hasOAuth: true })));
    try {
      fireEvent.click(screen.getByRole('checkbox', { name: 'at-store' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' }));
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked());
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' })).toBeChecked());
    } finally {
      fetchSpy.mockRestore();
    }
    // The discovered client ID has not been successfully synchronized yet.
    expect(screen.getByRole('region', { name: 'oauth_metadata_section' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('app.example.com', {
      isPublic: true,
      appInfoSources: ['atstore', 'tokimeki'],
    }));
  });

  it('preserves appInfoSources and does not send manual switch when list_in_directory is turned off', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore', 'tokimeki'],
      atstoreOAuthManaged: true,
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.queryByRole('region', { name: 'oauth_metadata_section' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      isPublic: false,
    }));
  });

  it('switches from external sources back to manual when the external toggle is turned off', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[1],
      isPublic: true,
      appInfoSources: ['atstore'],
      description: 'Current',
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    const externalToggle = screen.getByRole('switch', { name: 'app_info_external_toggle' });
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
        fireEvent.click(screen.getByRole('switch', { name: 'app_info_external_toggle' }));
        const tokimekiCheckbox = await screen.findByRole('checkbox', { name: 'TOKIMEKI Atmosphere' });
        fireEvent.click(tokimekiCheckbox);
        await waitFor(() => expect(screen.getByRole('button', { name: 'save' })).toBeDisabled());
        await screen.findByText(error);
        expect(tokimekiCheckbox).not.toBeChecked();
        await waitFor(() => expect(screen.getByRole('button', { name: 'save' })).toBeEnabled());
        expect(onUpdateSettings).not.toHaveBeenCalled();
      } finally {
        fetchSpy.mockRestore();
      }
    },
  );

  it('hides the OAuth section completely when at-store provides OAuth and no manual oauthClientId is set', () => {
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore'],
      atstoreOAuthManaged: true,
      externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
      oauthClientId: undefined,
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked();
    expect(screen.queryByRole('region', { name: 'oauth_metadata_section' })).not.toBeInTheDocument();
    expect(screen.queryByText('atstore_load')).not.toBeInTheDocument();
    expect(screen.queryByText('manual_entry')).not.toBeInTheDocument();
    for (const field of ['description_label', 'category_label', 'oauth_client_id_label', 'privacy_policy_url', 'terms_of_service_url']) {
      expect(screen.queryByLabelText(field)).not.toBeInTheDocument();
    }
  });

  it('allows manual OAuth setup when at-store metadata is unavailable without unlinking the app info', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0], appInfoSources: ['atstore'], atstoreOAuthManaged: false,
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked();
    fireEvent.change(screen.getByLabelText('oauth_client_id_label'), { target: { value: 'alice.bsky.social/client.json' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      oauthClientId: 'https://alice.bsky.social/client.json',
    }));
  });

  it('keeps manual OAuth and policy links available when only TOKIMEKI Atmosphere is selected', () => {
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      appInfoSources: ['tokimeki'],
      externalAppInfoCategorySlugs: ['social'],
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' })).toBeChecked();
    expect(screen.getByLabelText('oauth_client_id_label')).toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toBeInTheDocument();
    expect(screen.getByLabelText('terms_of_service_url')).toBeInTheDocument();
    expect(screen.queryByLabelText('description_label')).not.toBeInTheDocument();
  });

  it('never shows manual description or category while external source is active even if fields are empty', () => {
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore'],
      externalAppInfoCategorySlugs: [],
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.queryByLabelText('description_label')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('category_placeholder')).not.toBeInTheDocument();
  });

  it('shows saved OAuth client_id directly without manual_entry toggle and strips https:// prefix', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = { ...sampleDomains[0], oauthClientId: 'https://alice.bsky.social/client.json' };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.queryByText('manual_entry')).not.toBeInTheDocument();
    const input = screen.getByLabelText('oauth_client_id_label');
    expect(input).toHaveValue('alice.bsky.social/client.json');

    // Editing without https:// submits full https:// URL
    fireEvent.change(input, { target: { value: 'alice.bsky.social/oauth.json' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledWith('alice.bsky.social', {
      oauthClientId: 'https://alice.bsky.social/oauth.json',
    }));

    // Pasting with https:// strips prefix in input and still submits normalized https:// URL
    fireEvent.change(input, { target: { value: 'https://alice.bsky.social/pasted.json' } });
    expect(input).toHaveValue('alice.bsky.social/pasted.json');
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenLastCalledWith('alice.bsky.social', {
      oauthClientId: 'https://alice.bsky.social/pasted.json',
    }));
  });

  it('keeps a manually set OAuth client_id visible even when at-store is selected', () => {
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore'],
      atstoreOAuthManaged: false,
      oauthClientId: 'https://alice.bsky.social/manual-client.json',
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked();
    expect(screen.getByRole('region', { name: 'oauth_metadata_section' })).toBeInTheDocument();
    expect(screen.getByLabelText('oauth_client_id_label')).toHaveValue('alice.bsky.social/manual-client.json');
  });

  it('keeps boarding inputs hidden when disabled and validates boarding URL when enabled', async () => {
    onUpdateSettings.mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    render(<DomainList domains={[sampleDomains[1]]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    const toggle = screen.getByRole('switch', { name: 'boarding_enable_toggle' });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByLabelText('boarding_url_label')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('app.example.com', { isPublic: true }));

    fireEvent.click(toggle);
    const input = screen.getByLabelText('boarding_url_label');
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(screen.getByText('boarding_url_required')).toBeInTheDocument();
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: 'http://app.example.com/callback' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(screen.getByText('invalid_boarding_url')).toBeInTheDocument();
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: 'unrelated.example/callback' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(screen.getByText('invalid_boarding_url')).toBeInTheDocument();
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);

    fireEvent.change(input, { target: { value: 'app.example.com/callback' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledTimes(2));
    expect(onUpdateSettings).toHaveBeenLastCalledWith('app.example.com', {
      isPublic: true,
      boardingUrl: 'https://app.example.com/callback',
    });
  });

  it('disables an existing boarding gate using the enable toggle', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    render(<DomainList domains={[sampleDomains[0]]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    const toggle = screen.getByRole('switch', { name: 'boarding_enable_toggle' });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(screen.queryByLabelText('boarding_url_label')).not.toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', { boardingUrl: null }));
  });

  it('switches the right pane to addNewView from the sidebar and returns when selecting a domain', () => {
    render(
      <DomainList
        domains={sampleDomains}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        addNewView={<div>add-new-stepper</div>}
      />,
    );
    const nav = within(screen.getByRole('navigation', { name: 'dashboard_tab' }));
    const addBtn = nav.getByRole('button', { name: 'new_app_registration' });
    fireEvent.click(addBtn);
    expect(screen.getByText('add-new-stepper')).toBeInTheDocument();
    expect(addBtn).toHaveAttribute('aria-current', 'page');

    const aliceBtn = nav.getByRole('button', { name: /alice\.bsky\.social/ });
    fireEvent.click(aliceBtn);
    expect(screen.queryByText('add-new-stepper')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'alice.bsky.social' })).toBeInTheDocument();
  });

  it('disables all form controls and sidebar navigation while saving', () => {
    render(
      <DomainList
        domains={sampleDomains}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        addNewView={<div>add-new-stepper</div>}
        loading
      />,
    );

    const nav = within(screen.getByRole('navigation', { name: 'dashboard_tab' }));
    expect(nav.getByRole('button', { name: /alice\.bsky\.social/ })).toBeDisabled();
    expect(nav.getByRole('button', { name: /app\.example\.com/ })).toBeDisabled();
    expect(nav.getByRole('button', { name: 'new_app_registration' })).toBeDisabled();

    expect(screen.getByLabelText('cancel_verification · alice.bsky.social')).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'list_in_directory' })).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'app_info_external_toggle' })).toBeDisabled();
    expect(screen.getByLabelText('description_label')).toBeDisabled();
    expect(screen.getByPlaceholderText('category_placeholder')).toBeDisabled();
    expect(screen.getByLabelText('oauth_client_id_label')).toBeDisabled();
    expect(screen.getByLabelText('privacy_policy_url')).toBeDisabled();
    expect(screen.getByLabelText('terms_of_service_url')).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'boarding_enable_toggle' })).toBeDisabled();
    expect(screen.getByLabelText('boarding_url_label')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'cancel' })).toBeDisabled();
  });

  it('supports manual appName editing and 600-character descriptions, hiding appName when external sources are enabled', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);

    render(
      <DomainList
        domains={[
          {
            ...sampleDomains[0],
            appName: 'Initial Name',
            manualAppName: 'Initial Name',
            description: 'Short',
          },
        ]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    const appNameInput = screen.getByLabelText('app_name_label');
    const descriptionInput = screen.getByLabelText('description_label');
    expect(appNameInput).toHaveValue('Initial Name');
    expect(screen.getByText('5 / 600')).toBeInTheDocument();

    const longDesc = 'b'.repeat(250);
    fireEvent.change(appNameInput, { target: { value: 'Updated App' } });
    fireEvent.change(descriptionInput, { target: { value: longDesc } });
    expect(screen.getByText('250 / 600')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'cancel' }));
    expect(screen.getByLabelText('app_name_label')).toHaveValue('Initial Name');
    expect(screen.getByLabelText('description_label')).toHaveValue('Short');

    fireEvent.change(screen.getByLabelText('app_name_label'), { target: { value: 'Saved App' } });
    fireEvent.change(screen.getByLabelText('description_label'), { target: { value: longDesc } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => {
      expect(onUpdateSettings).toHaveBeenCalledWith('alice.bsky.social', {
        appName: 'Saved App',
        description: longDesc,
      });
    });

    fireEvent.click(screen.getByRole('switch', { name: 'app_info_external_toggle' }));
    expect(screen.queryByLabelText('app_name_label')).not.toBeInTheDocument();
  });
});
