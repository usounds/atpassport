// @vitest-environment jsdom
import { useState } from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act, within } from '@/test/utils';
import { DomainList, type DomainSettingsPatch, type OAuthMetadataFetchResult } from '../DomainList';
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
  const onFetchOAuthMetadata = vi.fn();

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
        domains={[{ ...sampleDomains[0], boardingUrl: undefined }]}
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
    expect(screen.getByRole('checkbox', { name: 'source_tokimeki' })).toBeInTheDocument();
    expect(screen.queryByLabelText('description_label')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'category_label' })).not.toBeInTheDocument();

    // Option B: block save when external toggle is ON with 0 checkboxes checked
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(await screen.findByText('app_info_source_required')).toBeInTheDocument();
    expect(screen.queryByLabelText('description_label')).not.toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(Response.json({ found: true, hasOAuth: true })));
    try {
      fireEvent.click(screen.getByRole('checkbox', { name: 'at-store' }));
      fireEvent.click(screen.getByRole('checkbox', { name: 'source_tokimeki' }));
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked());
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'source_tokimeki' })).toBeChecked());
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
    expect(screen.getByRole('region', { name: 'oauth_metadata_section' })).toBeInTheDocument();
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
        const tokimekiCheckbox = await screen.findByRole('checkbox', { name: 'source_tokimeki' });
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

  it('keeps the OAuth section visible with read-only AT Store metadata when at-store manages OAuth', () => {
    const domain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore'],
      atstoreOAuthManaged: true,
      externalAppInfoCategorySlugs: ['apps/bluesky/moderation'],
      oauthClientId: undefined,
      atstoreOAuthClientId: 'https://alice.bsky.social/oauth.json',
      atstorePrivacyPolicyUrl: 'https://alice.bsky.social/atstore-privacy',
      atstoreTermsOfServiceUrl: 'https://alice.bsky.social/atstore-terms',
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00Z',
    } as NetAtpassportVerifyList.Domain;
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked();
    const oauthRegion = screen.getByRole('region', { name: 'oauth_metadata_section' });
    expect(within(oauthRegion).getByText('oauth_managed_by_atstore')).toBeInTheDocument();
    expect(within(oauthRegion).getByText('oauth_synced_preview')).toBeInTheDocument();
    expect(within(oauthRegion).getByText(/oauth_synced_at/)).toBeInTheDocument();
    expect(within(oauthRegion).getByLabelText('oauth_client_id_label')).toHaveValue('alice.bsky.social/oauth.json');
    expect(within(oauthRegion).getByLabelText('oauth_client_id_label')).toHaveAttribute('readonly');
    expect(within(oauthRegion).getByLabelText('privacy_policy_url')).toHaveValue('https://alice.bsky.social/atstore-privacy');
    expect(within(oauthRegion).getByLabelText('terms_of_service_url')).toHaveValue('https://alice.bsky.social/atstore-terms');
    expect(within(oauthRegion).queryByRole('button', { name: 'oauth_fetch' })).not.toBeInTheDocument();
    expect(screen.queryByText('atstore_load')).not.toBeInTheDocument();
    expect(screen.queryByText('manual_entry')).not.toBeInTheDocument();
    for (const field of ['description_label', 'category_label']) {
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
    // Changing the client_id clears the previous policy URLs; re-entering them sends them explicitly.
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('');
    expect(screen.getByLabelText('terms_of_service_url')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('privacy_policy_url'), {
      target: { value: 'https://alice.example/privacy' },
    });
    fireEvent.change(screen.getByLabelText('terms_of_service_url'), {
      target: { value: 'https://alice.example/terms' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      oauthClientId: 'https://alice.bsky.social/client.json',
      privacyPolicyUrl: 'https://alice.example/privacy',
      termsOfServiceUrl: 'https://alice.example/terms',
    }));
  });

  it('keeps manual OAuth and policy links available when only TOKIMEKI Apps is selected', () => {
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      appInfoSources: ['tokimeki'],
      externalAppInfoCategorySlugs: ['social'],
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.getByRole('checkbox', { name: 'source_tokimeki' })).toBeChecked();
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
    expect(screen.queryByRole('button', { name: 'category_label' })).not.toBeInTheDocument();
  });

  it('shows saved OAuth client_id directly without manual_entry toggle and strips https:// prefix', async () => {
    onUpdateSettings.mockResolvedValueOnce(true).mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      boardingUrl: undefined,
      oauthClientId: 'https://alice.bsky.social/client.json',
    };
    render(<DomainList domains={[domain]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />);
    expect(screen.queryByText('manual_entry')).not.toBeInTheDocument();
    const input = screen.getByLabelText('oauth_client_id_label');
    expect(input).toHaveValue('alice.bsky.social/client.json');

    // Editing without https:// submits full https:// URL and does not resend old policy URLs
    fireEvent.change(input, { target: { value: 'alice.bsky.social/oauth.json' } });
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledWith('alice.bsky.social', {
      oauthClientId: 'https://alice.bsky.social/oauth.json',
    }));

    // Pasting with https:// strips prefix in input and still submits normalized https:// URL
    const updatedInput = screen.getByLabelText('oauth_client_id_label');
    fireEvent.change(updatedInput, { target: { value: 'https://alice.bsky.social/pasted.json' } });
    expect(updatedInput).toHaveValue('alice.bsky.social/pasted.json');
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
    const { rerender } = render(
      <DomainList domains={[sampleDomains[1]]} onWithdraw={onWithdraw} onUpdateSettings={onUpdateSettings} />,
    );
    const toggle = screen.getByRole('switch', { name: 'boarding_enable_toggle' });
    expect(toggle).not.toBeChecked();
    expect(screen.queryByLabelText('boarding_url_label')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('app.example.com', { isPublic: true }));

    rerender(
      <DomainList
        domains={[{ ...sampleDomains[1], isPublic: true }]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    const updatedToggle = screen.getByRole('switch', { name: 'boarding_enable_toggle' });
    expect(updatedToggle).not.toBeChecked();
    fireEvent.click(updatedToggle);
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
    expect(await screen.findByText('policy_required')).toBeInTheDocument();
    expect(onUpdateSettings).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('privacy_policy_url'), {
      target: { value: 'https://app.example.com/privacy' },
    });
    fireEvent.change(screen.getByLabelText('terms_of_service_url'), {
      target: { value: 'https://app.example.com/terms' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledTimes(2));
    expect(onUpdateSettings).toHaveBeenLastCalledWith('app.example.com', {
      boardingUrl: 'https://app.example.com/callback',
      privacyPolicyUrl: 'https://app.example.com/privacy',
      termsOfServiceUrl: 'https://app.example.com/terms',
    });
  });

  it.each([
    ['file', 'app.example.com'],
    ['dns', 'dns.example.com'],
  ] as const)('accepts a subdomain boardingUrl for %s-verified domains', async (method, verifiedDomain) => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      domain: verifiedDomain,
      isPublic: true,
      method,
      status: 'approved',
      verifiedAt: '2026-12-02T00:00:00Z',
      privacyPolicyUrl: `https://${verifiedDomain}/privacy`,
      termsOfServiceUrl: `https://${verifiedDomain}/terms`,
    };
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    fireEvent.click(screen.getByRole('switch', { name: 'boarding_enable_toggle' }));
    fireEvent.change(screen.getByLabelText('boarding_url_label'), {
      target: { value: `api.${verifiedDomain}/callback` },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith(verifiedDomain, {
      boardingUrl: `https://api.${verifiedDomain}/callback`,
    }));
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
    expect(screen.getByRole('button', { name: 'category_label' })).toBeDisabled();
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

  it('fetches OAuth client metadata via callback, shows preview, and clears the client id', async () => {
    onFetchOAuthMetadata.mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId: 'https://alice.bsky.social/client.json',
        appName: 'Alice App',
        appUrl: 'https://alice.example',
        privacyPolicyUrl: 'https://alice.example/privacy',
        termsOfServiceUrl: 'https://alice.example/terms',
      },
    });
    render(
      <DomainList
        domains={[sampleDomains[0]]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );

    const fetchButton = screen.getByRole('button', { name: 'oauth_fetch' });
    expect(fetchButton).toBeDisabled();
    const clientInput = screen.getByLabelText('oauth_client_id_label');
    // The fetch button shares the row with the input, while the description sits below the row.
    const description = screen.getByText('oauth_client_id_description');
    const controlRow = fetchButton.parentElement;
    expect(controlRow).not.toBeNull();
    expect(controlRow).toContainElement(clientInput);
    expect(controlRow?.contains(description)).toBe(false);
    expect(description.previousElementSibling).toBe(controlRow);
    expect(description.parentElement?.contains(description)).toBe(true);
    expect(clientInput).toHaveAttribute('aria-describedby', description.id);
    fireEvent.change(clientInput, { target: { value: 'alice.bsky.social/client.json' } });
    expect(fetchButton).toBeEnabled();

    fireEvent.click(fetchButton);
    await waitFor(() => expect(onFetchOAuthMetadata).toHaveBeenCalledWith(
      'alice.bsky.social',
      'https://alice.bsky.social/client.json',
    ));

    expect(await screen.findByText('Alice App')).toBeInTheDocument();
    expect(screen.getByText('oauth_fetch_result')).toBeInTheDocument();
    expect(screen.getByText('oauth_policies_ready')).toBeInTheDocument();
    expect(screen.getByText('https://alice.example/terms')).toBeInTheDocument();
    expect(screen.getByText('https://alice.example/privacy')).toBeInTheDocument();
    expect(screen.getByText('policy_managed_by_oauth')).toBeInTheDocument();
    const privacyInput = screen.getByLabelText('privacy_policy_url');
    const termsInput = screen.getByLabelText('terms_of_service_url');
    expect(privacyInput).toHaveValue('https://alice.example/privacy');
    expect(privacyInput).toHaveAttribute('readonly');
    expect(termsInput).toHaveValue('https://alice.example/terms');
    expect(termsInput).toHaveAttribute('readonly');
    expect(screen.getAllByText('oauth_synced_from_metadata')).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'clear' }));
    expect(clientInput).toHaveValue('');
    expect(screen.queryByText('Alice App')).not.toBeInTheDocument();
    const clearedPrivacyInput = screen.getByLabelText('privacy_policy_url');
    const clearedTermsInput = screen.getByLabelText('terms_of_service_url');
    expect(clearedPrivacyInput).not.toHaveAttribute('readonly');
    expect(clearedPrivacyInput).toHaveValue('https://alice.example/privacy');
    expect(clearedTermsInput).not.toHaveAttribute('readonly');
    expect(clearedTermsInput).toHaveValue('https://alice.example/terms');
    expect(screen.queryByText('oauth_synced_from_metadata')).not.toBeInTheDocument();
  });

  it('prevents duplicate metadata fetches and shows loading while fetching', async () => {
    const pending = Promise.withResolvers<{
      ok: boolean;
      metadata: { appName: string; privacyPolicyUrl: string; termsOfServiceUrl: string };
    }>();
    onFetchOAuthMetadata.mockReturnValueOnce(pending.promise);
    render(
      <DomainList
        domains={[sampleDomains[0]]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    fireEvent.change(screen.getByLabelText('oauth_client_id_label'), {
      target: { value: 'alice.bsky.social/client.json' },
    });
    const fetchButton = screen.getByRole('button', { name: 'oauth_fetch' });
    fireEvent.click(fetchButton);
    fireEvent.click(fetchButton);
    expect(onFetchOAuthMetadata).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('button', { name: 'oauth_fetch' })).toBeDisabled());

    pending.resolve({
      ok: true,
      metadata: {
        appName: 'Alice App',
        privacyPolicyUrl: 'https://alice.example/privacy',
        termsOfServiceUrl: 'https://alice.example/terms',
      },
    });
    expect(await screen.findByText('Alice App')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'oauth_fetch' })).toBeEnabled();
  });

  it('maps OAuth metadata callback errors to translated messages', async () => {
    onFetchOAuthMetadata
      .mockResolvedValueOnce({ ok: false, error: 'invalid_oauth_metadata' })
      .mockResolvedValueOnce({ ok: false, error: 'forbidden' });
    render(
      <DomainList
        domains={[sampleDomains[0]]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    fireEvent.change(screen.getByLabelText('oauth_client_id_label'), {
      target: { value: 'alice.bsky.social/client.json' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    const firstError = await screen.findByText('invalid_oauth_metadata');
    expect(firstError).toHaveAttribute('role', 'alert');
    const errorInput = screen.getByLabelText('oauth_client_id_label');
    expect(errorInput).toHaveAttribute('aria-invalid', 'true');
    expect(errorInput.getAttribute('aria-describedby')).toContain(firstError.id);
    expect(screen.getByRole('button', { name: 'oauth_fetch' }).parentElement).not.toContainElement(firstError);
    expect(screen.queryByText('oauth_fetch_result')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('forbidden')).toBeInTheDocument();
  });

  it('shows readonly metadata policies and saves manual fallback together with syncMetadata', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    onFetchOAuthMetadata.mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId: 'https://alice.bsky.social/client.json',
        appName: 'Alice App',
        appUrl: null,
        privacyPolicyUrl: 'https://alice.example/privacy',
        termsOfServiceUrl: null,
      },
    });
    render(
      <DomainList
        domains={[{
          ...sampleDomains[0],
          boardingUrl: undefined,
          oauthClientId: 'https://alice.bsky.social/client.json',
          privacyPolicyUrl: undefined,
          termsOfServiceUrl: undefined,
        }]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('Alice App')).toBeInTheDocument();
    expect(screen.getByText('oauth_policies_missing')).toBeInTheDocument();
    expect(screen.getByText('oauth_policy_fallback_hint')).toBeInTheDocument();
    const privacyInput = screen.getByLabelText('privacy_policy_url');
    expect(privacyInput).toHaveValue('https://alice.example/privacy');
    expect(privacyInput).toHaveAttribute('readonly');
    const termsInput = screen.getByLabelText('terms_of_service_url');
    expect(termsInput).not.toHaveAttribute('readonly');
    expect(screen.getAllByText('oauth_synced_from_metadata')).toHaveLength(1);

    fireEvent.change(termsInput, { target: { value: 'https://alice.example/manual-terms' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      termsOfServiceUrl: 'https://alice.example/manual-terms',
      syncMetadata: true,
      expectedOAuthClientId: 'https://alice.bsky.social/client.json',
    }));
  });

  it('keeps the AT Store-managed OAuth view while private and allows filling missing policies manually', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain = {
      ...sampleDomains[0],
      isPublic: false,
      appInfoSources: ['atstore'],
      atstoreOAuthManaged: true,
      externalAppInfoCategorySlugs: ['social'],
      oauthClientId: undefined,
      atstoreOAuthClientId: 'https://alice.bsky.social/atstore-oauth.json',
      atstorePrivacyPolicyUrl: 'https://alice.bsky.social/atstore-privacy',
      atstoreTermsOfServiceUrl: undefined,
      privacyPolicyUrl: undefined,
      termsOfServiceUrl: undefined,
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00Z',
    } as NetAtpassportVerifyList.Domain;
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    expect(screen.getByText('oauth_managed_by_atstore')).toBeInTheDocument();
    const privacyInput = screen.getByLabelText('privacy_policy_url');
    expect(privacyInput).toHaveValue('https://alice.bsky.social/atstore-privacy');
    expect(privacyInput).toHaveAttribute('readonly');
    expect(screen.getByText('oauth_synced_from_atstore')).toBeInTheDocument();
    const termsInput = screen.getByLabelText('terms_of_service_url');
    expect(termsInput).not.toHaveAttribute('readonly');
    expect(termsInput).toHaveValue('');
    expect(screen.getByText('oauth_atstore_policy_missing')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'oauth_fetch' })).not.toBeInTheDocument();

    fireEvent.change(termsInput, { target: { value: 'https://alice.bsky.social/manual-terms' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      termsOfServiceUrl: 'https://alice.bsky.social/manual-terms',
    }));
  });

  it('does not resend old policy URLs when clearing a manual OAuth client id', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      boardingUrl: undefined,
      oauthClientId: 'https://alice.bsky.social/client.json',
    };
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'clear' }));
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('');
    expect(screen.getByLabelText('terms_of_service_url')).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      oauthClientId: null,
    }));
  });

  it('uses newly fetched metadata instead of old policy URLs after changing the OAuth client id', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    onFetchOAuthMetadata.mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId: 'https://alice.bsky.social/new-client.json',
        appName: 'Alice App',
        privacyPolicyUrl: 'https://alice.example/new-privacy',
        termsOfServiceUrl: 'https://alice.example/new-terms',
      },
    });
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      oauthClientId: 'https://alice.bsky.social/client.json',
    };
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    fireEvent.change(screen.getByLabelText('oauth_client_id_label'), {
      target: { value: 'alice.bsky.social/new-client.json' },
    });
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('');
    expect(screen.getByLabelText('terms_of_service_url')).toHaveValue('');
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('Alice App')).toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('https://alice.example/new-privacy');
    expect(screen.getByLabelText('privacy_policy_url')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('terms_of_service_url')).toHaveValue('https://alice.example/new-terms');

    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      oauthClientId: 'https://alice.bsky.social/new-client.json',
    }));
  });

  it('switches to AT Store OAuth policies when clearing a manual client id', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore'],
      atstoreOAuthManaged: true,
      atstoreOAuthClientId: 'https://alice.bsky.social/atstore-oauth.json',
      atstorePrivacyPolicyUrl: 'https://alice.bsky.social/atstore-privacy',
      atstoreTermsOfServiceUrl: 'https://alice.bsky.social/atstore-terms',
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00Z',
      oauthClientId: 'https://alice.bsky.social/client.json',
      privacyPolicyUrl: 'https://alice.example/old-privacy',
      termsOfServiceUrl: 'https://alice.example/old-terms',
    } as NetAtpassportVerifyList.Domain;
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    expect(screen.queryByText('oauth_managed_by_atstore')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'clear' }));
    expect(screen.getByText('oauth_managed_by_atstore')).toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('https://alice.bsky.social/atstore-privacy');
    expect(screen.getByLabelText('privacy_policy_url')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('terms_of_service_url')).toHaveValue('https://alice.bsky.social/atstore-terms');
    expect(screen.getByLabelText('terms_of_service_url')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('oauth_client_id_label')).toHaveValue('alice.bsky.social/atstore-oauth.json');
    expect(screen.getByLabelText('oauth_client_id_label')).toHaveAttribute('readonly');

    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      oauthClientId: null,
    }));
  });

  it('uses saved AT Store sources for OAuth view decisions when source changes are not saved while private', () => {
    const domain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore'],
      atstoreOAuthManaged: true,
      atstoreOAuthClientId: 'https://alice.bsky.social/atstore-oauth.json',
      atstorePrivacyPolicyUrl: 'https://alice.bsky.social/atstore-privacy',
      atstoreTermsOfServiceUrl: 'https://alice.bsky.social/atstore-terms',
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00Z',
    } as NetAtpassportVerifyList.Domain;
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    expect(screen.getByText('oauth_managed_by_atstore')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'app_info_external_toggle' }));
    expect(screen.queryByText('oauth_managed_by_atstore')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    expect(screen.getByText('oauth_managed_by_atstore')).toBeInTheDocument();
  });

  it('preserves unsaved edits and fetched metadata preview when verifiedAt changes for the same domain', async () => {
    onFetchOAuthMetadata.mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId: 'https://alice.bsky.social/client.json',
        appName: 'Alice App',
        privacyPolicyUrl: 'https://alice.example/privacy',
        termsOfServiceUrl: 'https://alice.example/terms',
      },
    });
    const base: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      appInfoSources: ['manual'],
      boardingUrl: undefined,
      description: 'Old description',
    };
    const { rerender } = render(
      <DomainList
        domains={[base]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    fireEvent.change(screen.getByLabelText('app_name_label'), { target: { value: 'Draft App' } });
    fireEvent.change(screen.getByLabelText('oauth_client_id_label'), {
      target: { value: 'alice.bsky.social/client.json' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('Alice App')).toBeInTheDocument();

    rerender(
      <DomainList
        domains={[{
          ...base,
          verifiedAt: '2026-12-15T00:00:00Z',
          appName: 'Remote App',
          description: 'Remote description',
          privacyPolicyUrl: 'https://remote.example/updated-privacy',
        }]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    expect(screen.getByLabelText('app_name_label')).toHaveValue('Draft App');
    expect(screen.getByLabelText('description_label')).toHaveValue('Remote description');
    expect(screen.getByLabelText('oauth_client_id_label')).toHaveValue('alice.bsky.social/client.json');
    expect(screen.getByText('Alice App')).toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('https://alice.example/privacy');
  });

  it('sends an explicitly re-entered AT Store fallback policy even when it matches the saved URL', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore'],
      atstoreOAuthManaged: true,
      atstoreOAuthClientId: 'https://alice.bsky.social/atstore-oauth.json',
      atstorePrivacyPolicyUrl: 'https://alice.bsky.social/atstore-privacy',
      atstoreTermsOfServiceUrl: undefined,
      atstoreOAuthSyncedAt: '2026-12-29T00:00:00Z',
      oauthClientId: 'https://alice.bsky.social/client.json',
      privacyPolicyUrl: 'https://alice.example/old-privacy',
      termsOfServiceUrl: 'https://alice.bsky.social/terms',
    } as NetAtpassportVerifyList.Domain;
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'clear' }));
    expect(screen.getByText('oauth_managed_by_atstore')).toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('https://alice.bsky.social/atstore-privacy');
    expect(screen.getByLabelText('privacy_policy_url')).toHaveAttribute('readonly');
    const termsInput = screen.getByLabelText('terms_of_service_url');
    expect(termsInput).toHaveValue('');
    fireEvent.change(termsInput, { target: { value: 'https://alice.bsky.social/terms' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      oauthClientId: null,
      termsOfServiceUrl: 'https://alice.bsky.social/terms',
    }));
  });

  it('restores saved policies when the client id is changed back and avoids sending removals', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      boardingUrl: undefined,
      oauthClientId: 'https://alice.bsky.social/client.json',
    };
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    const clientInput = screen.getByLabelText('oauth_client_id_label');
    fireEvent.change(clientInput, { target: { value: 'alice.bsky.social/new-client.json' } });
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('');
    expect(screen.getByLabelText('terms_of_service_url')).toHaveValue('');
    fireEvent.change(clientInput, { target: { value: 'alice.bsky.social/client.json' } });
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('https://alice.example/privacy');
    expect(screen.getByLabelText('terms_of_service_url')).toHaveValue('https://alice.example/terms');

    fireEvent.change(screen.getByLabelText('description_label'), {
      target: { value: 'Updated description' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      description: 'Updated description',
    }));
  });

  it('re-syncs from saved props after save success, clears the preview, and does not resend stale policies', async () => {
    const savedPolicy = {
      privacy: 'https://alice.example/server-privacy',
      terms: 'https://alice.example/server-terms',
    };
    onFetchOAuthMetadata.mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId: 'https://alice.bsky.social/client.json',
        appName: 'Alice App',
        privacyPolicyUrl: savedPolicy.privacy,
        termsOfServiceUrl: savedPolicy.terms,
      },
    });
    const updates: DomainSettingsPatch[] = [];
    const initialDomain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      boardingUrl: undefined,
      description: 'Initial',
    };

    function Harness() {
      const [domain, setDomain] = useState(initialDomain);
      return (
        <DomainList
          domains={[domain]}
          onWithdraw={onWithdraw}
          onUpdateSettings={async (_domain, patch) => {
            updates.push(patch);
            setDomain((previous) => ({
              ...previous,
              ...(patch.oauthClientId !== undefined
                ? { oauthClientId: patch.oauthClientId ?? undefined }
                : {}),
              ...(patch.oauthClientId
                ? {
                    privacyPolicyUrl: savedPolicy.privacy,
                    termsOfServiceUrl: savedPolicy.terms,
                  }
                : {}),
              verifiedAt: '2026-12-20T00:00:00Z',
            }) as NetAtpassportVerifyList.Domain);
            return true;
          }}
          onFetchOAuthMetadata={onFetchOAuthMetadata}
        />
      );
    }

    render(<Harness />);
    fireEvent.change(screen.getByLabelText('oauth_client_id_label'), {
      target: { value: 'alice.bsky.social/client.json' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('Alice App')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(updates).toHaveLength(1));
    expect(updates[0]).toEqual({ oauthClientId: 'https://alice.bsky.social/client.json' });
    await waitFor(() => expect(screen.queryByText('Alice App')).not.toBeInTheDocument());
    expect(screen.getByLabelText('oauth_client_id_label')).toHaveValue('alice.bsky.social/client.json');
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue(savedPolicy.privacy);
    expect(screen.getByLabelText('privacy_policy_url')).not.toHaveAttribute('readonly');
    expect(screen.getByLabelText('terms_of_service_url')).toHaveValue(savedPolicy.terms);

    fireEvent.change(screen.getByLabelText('description_label'), { target: { value: 'Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(updates).toHaveLength(2));
    expect(updates[1]).toEqual({ description: 'Updated' });
  });

  it('blocks clearing a manual OAuth client id when boarding lacks policies, then saves explicit URLs', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      oauthClientId: 'https://alice.bsky.social/client.json',
      privacyPolicyUrl: undefined,
      termsOfServiceUrl: undefined,
    };
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'clear' }));
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(await screen.findByText('policy_required')).toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('privacy_policy_url'), {
      target: { value: 'https://alice.bsky.social/privacy' },
    });
    fireEvent.change(screen.getByLabelText('terms_of_service_url'), {
      target: { value: 'https://alice.bsky.social/terms' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      oauthClientId: null,
      privacyPolicyUrl: 'https://alice.bsky.social/privacy',
      termsOfServiceUrl: 'https://alice.bsky.social/terms',
    }));
  });

  it('sends edited manual fallback policy URLs for an unchanged OAuth client without syncMetadata', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const domain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[0],
      boardingUrl: undefined,
      oauthClientId: 'https://alice.bsky.social/client.json',
      privacyPolicyUrl: 'https://alice.example/manual-privacy',
      termsOfServiceUrl: 'https://alice.example/terms',
    };
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    fireEvent.change(screen.getByLabelText('privacy_policy_url'), {
      target: { value: 'https://alice.example/manual-privacy-v2' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      privacyPolicyUrl: 'https://alice.example/manual-privacy-v2',
    }));
  });

  it('blocks saving direct sign-in when both policies are missing, then accepts manual URLs', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    render(
      <DomainList
        domains={[{
          ...sampleDomains[0],
          privacyPolicyUrl: undefined,
          termsOfServiceUrl: undefined,
        }]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    fireEvent.change(screen.getByLabelText('privacy_policy_url'), {
      target: { value: 'https://alice.bsky.social/privacy' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(await screen.findByText('policy_required')).toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('terms_of_service_url'), {
      target: { value: 'https://alice.bsky.social/terms' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('alice.bsky.social', {
      privacyPolicyUrl: 'https://alice.bsky.social/privacy',
      termsOfServiceUrl: 'https://alice.bsky.social/terms',
    }));
  });

  it('keeps effective external enabled when adding a source after a background update introduces external sources', async () => {
    onUpdateSettings.mockResolvedValueOnce(true);
    const initialDomain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[1],
      isPublic: true,
      appInfoSources: ['manual'],
    };
    const { rerender } = render(
      <DomainList
        domains={[initialDomain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    expect(screen.queryByRole('checkbox', { name: 'at-store' })).not.toBeInTheDocument();

    rerender(
      <DomainList
        domains={[{
          ...initialDomain,
          appInfoSources: ['atstore'],
          verifiedAt: '2026-12-15T00:00:00Z',
        }]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked();
    expect(screen.queryByLabelText('description_label')).not.toBeInTheDocument();

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(
      () => Promise.resolve(Response.json({ found: true, hasOAuth: true })),
    );
    try {
      fireEvent.click(screen.getByRole('checkbox', { name: 'source_tokimeki' }));
      await waitFor(() => expect(screen.getByRole('checkbox', { name: 'source_tokimeki' })).toBeChecked());
    } finally {
      fetchSpy.mockRestore();
    }

    await waitFor(() => expect(screen.getByRole('button', { name: 'save' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledExactlyOnceWith('app.example.com', {
      appInfoSources: ['atstore', 'tokimeki'],
    }));
  });

  it('invalidates fetched metadata preview when saved client id changes in background', async () => {
    const domainA = {
      ...sampleDomains[0],
      appInfoSources: ['manual'],
      oauthClientId: 'https://alice.bsky.social/a.json',
      privacyPolicyUrl: undefined,
      termsOfServiceUrl: undefined,
    } as NetAtpassportVerifyList.Domain;
    const domainB = {
      ...domainA,
      oauthClientId: 'https://alice.bsky.social/b.json',
      verifiedAt: '2026-12-15T00:00:00Z',
    } as NetAtpassportVerifyList.Domain;
    onFetchOAuthMetadata.mockResolvedValueOnce({
      ok: true,
      metadata: {
        oauthClientId: 'https://alice.bsky.social/a.json',
        appName: 'Alice A',
        privacyPolicyUrl: 'https://a.example/privacy',
        termsOfServiceUrl: 'https://a.example/terms',
      },
    });
    const { rerender } = render(
      <DomainList
        domains={[domainA]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    expect(await screen.findByText('Alice A')).toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('https://a.example/privacy');
    expect(screen.getByLabelText('privacy_policy_url')).toHaveAttribute('readonly');

    rerender(
      <DomainList
        domains={[domainB]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    expect(screen.getByLabelText('oauth_client_id_label')).toHaveValue('alice.bsky.social/b.json');
    expect(screen.queryByText('Alice A')).not.toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('');
    expect(screen.getByLabelText('privacy_policy_url')).not.toHaveAttribute('readonly');

    fireEvent.change(screen.getByLabelText('privacy_policy_url'), {
      target: { value: 'https://manual.example/privacy' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'save' }));
    expect(await screen.findByText('policy_required')).toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();
  });

  it('ignores an in-flight metadata response when the effective client id changes first', async () => {
    const domainA = {
      ...sampleDomains[0],
      appInfoSources: ['manual'],
      oauthClientId: 'https://alice.bsky.social/a.json',
      privacyPolicyUrl: undefined,
      termsOfServiceUrl: undefined,
    } as NetAtpassportVerifyList.Domain;
    const domainB = {
      ...domainA,
      oauthClientId: 'https://alice.bsky.social/b.json',
      verifiedAt: '2026-12-15T00:00:00Z',
    } as NetAtpassportVerifyList.Domain;
    const pending = Promise.withResolvers<OAuthMetadataFetchResult>();
    onFetchOAuthMetadata.mockReturnValueOnce(pending.promise);

    const { rerender } = render(
      <DomainList
        domains={[domainA]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'oauth_fetch' }));
    await waitFor(() => expect(onFetchOAuthMetadata).toHaveBeenCalledWith(
      'alice.bsky.social',
      'https://alice.bsky.social/a.json',
    ));

    rerender(
      <DomainList
        domains={[domainB]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
        onFetchOAuthMetadata={onFetchOAuthMetadata}
      />,
    );
    await act(async () => {
      pending.resolve({
        ok: true,
        metadata: {
          oauthClientId: 'https://alice.bsky.social/a.json',
          appName: 'Alice A',
          privacyPolicyUrl: 'https://a.example/privacy',
          termsOfServiceUrl: 'https://a.example/terms',
        },
      });
      await pending.promise;
    });
    expect(screen.queryByText('Alice A')).not.toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('');
    expect(screen.getByLabelText('privacy_policy_url')).not.toHaveAttribute('readonly');
  });

  it('shows an OAuth metadata loading placeholder for stale AT Store-managed domains', () => {
    const staleDomain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore'],
      isPublic: true,
      externalAppInfoStale: true,
      atstoreOAuthManaged: false,
      atstoreOAuthClientId: undefined,
      atstoreOAuthSyncedAt: undefined,
      atstorePrivacyPolicyUrl: undefined,
      atstoreTermsOfServiceUrl: undefined,
      oauthClientId: undefined,
      privacyPolicyUrl: undefined,
      termsOfServiceUrl: undefined,
    } as NetAtpassportVerifyList.Domain;
    const { rerender } = render(
      <DomainList
        domains={[staleDomain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    expect(screen.getByText('oauth_metadata_loading')).toBeInTheDocument();
    expect(screen.queryByText('oauth_managed_by_atstore')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('oauth_client_id_label')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('privacy_policy_url')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('terms_of_service_url')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'list_in_directory' }));
    const saveButton = screen.getByRole('button', { name: 'save' });
    expect(saveButton).toBeDisabled();
    fireEvent.click(saveButton);
    expect(screen.queryByText('policy_required')).not.toBeInTheDocument();
    expect(onUpdateSettings).not.toHaveBeenCalled();

    rerender(
      <DomainList
        domains={[{
          ...staleDomain,
          externalAppInfoStale: false,
          atstoreOAuthManaged: true,
          atstoreOAuthClientId: 'https://alice.bsky.social/atstore-oauth.json',
          atstorePrivacyPolicyUrl: 'https://alice.bsky.social/atstore-privacy',
          atstoreTermsOfServiceUrl: 'https://alice.bsky.social/atstore-terms',
          atstoreOAuthSyncedAt: '2026-12-29T00:00:00Z',
          verifiedAt: '2026-12-15T00:00:00Z',
        }]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    expect(screen.queryByText('oauth_metadata_loading')).not.toBeInTheDocument();
    expect(screen.getByText('oauth_managed_by_atstore')).toBeInTheDocument();
    expect(screen.getByLabelText('oauth_client_id_label')).toHaveValue('alice.bsky.social/atstore-oauth.json');
    expect(screen.getByLabelText('oauth_client_id_label')).toHaveAttribute('readonly');
    expect(screen.getByLabelText('privacy_policy_url')).toHaveValue('https://alice.bsky.social/atstore-privacy');
    expect(screen.getByLabelText('privacy_policy_url')).toHaveAttribute('readonly');
  });

  it('shows manual OAuth inputs when AT Store has no OAuth metadata and is not stale', () => {
    const domain = {
      ...sampleDomains[0],
      appInfoSources: ['atstore'],
      isPublic: true,
      externalAppInfoStale: false,
      atstoreOAuthManaged: false,
      atstoreOAuthClientId: undefined,
      atstoreOAuthSyncedAt: undefined,
      oauthClientId: undefined,
    } as NetAtpassportVerifyList.Domain;
    render(
      <DomainList
        domains={[domain]}
        onWithdraw={onWithdraw}
        onUpdateSettings={onUpdateSettings}
      />,
    );

    expect(screen.queryByText('oauth_metadata_loading')).not.toBeInTheDocument();
    expect(screen.queryByText('oauth_managed_by_atstore')).not.toBeInTheDocument();
    expect(screen.getByLabelText('oauth_client_id_label')).toBeInTheDocument();
    expect(screen.getByLabelText('privacy_policy_url')).toBeInTheDocument();
    expect(screen.getByLabelText('terms_of_service_url')).toBeInTheDocument();
  });

  describe('navigation, loading and settings focus', () => {
    it('moves focus to the detail heading only after an explicit row or add action', () => {
      const { rerender } = render(
        <DomainList
          domains={sampleDomains}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
          addNewView={<div><h2>add-new-heading</h2></div>}
        />,
      );
      const initialHeading = screen.getByRole('heading', { name: 'alice.bsky.social' });
      expect(initialHeading).not.toHaveFocus();

      const nav = within(screen.getByRole('navigation', { name: 'dashboard_tab' }));
      fireEvent.click(nav.getByRole('button', { name: /app\.example\.com/ }));
      expect(screen.getByRole('heading', { name: 'app.example.com' })).toHaveFocus();

      fireEvent.click(nav.getByRole('button', { name: 'new_app_registration' }));
      expect(screen.getByRole('heading', { name: 'add-new-heading' })).toHaveFocus();

      fireEvent.click(nav.getByRole('button', { name: /alice\.bsky\.social/ }));
      const detailHeading = screen.getByRole('heading', { name: 'alice.bsky.social' });
      expect(detailHeading).toHaveFocus();

      const appNameInput = screen.getByLabelText('app_name_label');
      appNameInput.focus();
      expect(appNameInput).toHaveFocus();
      rerender(
        <DomainList
          domains={[
            {
              ...sampleDomains[0],
              verifiedAt: '2026-12-20T00:00:00Z',
              description: 'Updated description',
            },
            sampleDomains[1],
          ]}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
          addNewView={<div><h2>add-new-heading</h2></div>}
        />,
      );
      expect(appNameInput).toHaveFocus();
      expect(screen.getByRole('heading', { name: 'alice.bsky.social' })).not.toHaveFocus();
    });

    it('shows a status overlay with inert panes during explicit list loading and restores focus', async () => {
      const domain = { ...sampleDomains[1], isPublic: true };
      const { rerender } = render(
        <DomainList
          domains={[domain]}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      const appNameInput = screen.getByLabelText('app_name_label');
      appNameInput.focus();
      expect(appNameInput).toHaveFocus();

      rerender(
        <DomainList
          domains={[domain]}
          listLoading
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      const status = screen.getByRole('status');
      expect(status).toHaveTextContent('fetching');
      expect(status).toHaveFocus();
      const nav = screen.getByRole('navigation', { name: 'dashboard_tab' });
      expect(nav.closest('[inert]')).not.toBeNull();
      expect(screen.queryByText('empty_domains')).not.toBeInTheDocument();

      rerender(
        <DomainList
          domains={[domain]}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      await waitFor(() => expect(appNameInput).toHaveFocus());
      expect(nav.closest('[inert]')).toBeNull();
      expect(screen.queryByRole('status')).not.toBeInTheDocument();
    });

    it('falls back to the selected detail heading when the loading focus origin disappears', async () => {
      const domainA = { ...sampleDomains[1], isPublic: true };
      const domainB = { ...sampleDomains[0], privacyPolicyUrl: undefined, termsOfServiceUrl: undefined };
      const { rerender } = render(
        <DomainList
          domains={[domainA]}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      screen.getByLabelText('app_name_label').focus();

      rerender(
        <DomainList
          domains={[domainA, domainB]}
          listLoading
          selectedDomainName={domainA.domain}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      expect(screen.getByRole('status')).toHaveFocus();

      rerender(
        <DomainList
          domains={[domainA, domainB]}
          listLoading={false}
          selectedDomainName={domainB.domain}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: domainB.domain })).toHaveFocus();
      });
    });

    it('restores focus to the new detail heading when a successful save remounts the panel', async () => {
      const baseDomain: NetAtpassportVerifyList.Domain = {
        ...sampleDomains[1],
        isPublic: true,
        manualAppName: '',
      };
      function Harness() {
        const [domain, setDomain] = useState(baseDomain);
        return (
          <DomainList
            domains={[domain]}
            onWithdraw={onWithdraw}
            onUpdateSettings={async (_domain, patch) => {
              setDomain((previous) => ({
                ...previous,
                appName: patch.appName ?? previous.appName,
                manualAppName: patch.appName ?? previous.manualAppName,
                verifiedAt: '2026-12-20T00:00:00Z',
              }));
              return true;
            }}
          />
        );
      }
      render(<Harness />);
      fireEvent.change(screen.getByLabelText('app_name_label'), {
        target: { value: 'Renamed App' },
      });
      const saveButton = screen.getByRole('button', { name: 'save' });
      saveButton.focus();
      fireEvent.click(saveButton);
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: baseDomain.domain })).toHaveFocus();
      });
      expect(screen.getByLabelText('app_name_label')).toHaveValue('Renamed App');
    });

    it('focuses the invalid boarding and policy fields when save validation fails', async () => {
      onUpdateSettings.mockResolvedValue(true);
      const domain: NetAtpassportVerifyList.Domain = {
        ...sampleDomains[1],
        isPublic: true,
        privacyPolicyUrl: undefined,
        termsOfServiceUrl: undefined,
      };
      render(
        <DomainList
          domains={[domain]}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      fireEvent.click(screen.getByRole('switch', { name: 'boarding_enable_toggle' }));
      const boardingInput = screen.getByLabelText('boarding_url_label');
      fireEvent.click(screen.getByRole('button', { name: 'save' }));
      expect(screen.getByText('boarding_url_required')).toBeInTheDocument();
      expect(boardingInput).toHaveFocus();

      fireEvent.change(boardingInput, { target: { value: 'http://app.example.com/callback' } });
      fireEvent.click(screen.getByRole('button', { name: 'save' }));
      expect(screen.getByText('invalid_boarding_url')).toBeInTheDocument();
      expect(boardingInput).toHaveFocus();

      fireEvent.change(boardingInput, { target: { value: 'app.example.com/callback' } });
      const privacyInput = screen.getByLabelText('privacy_policy_url');
      const termsInput = screen.getByLabelText('terms_of_service_url');
      fireEvent.click(screen.getByRole('button', { name: 'save' }));
      expect(await screen.findByText('policy_required')).toBeInTheDocument();
      expect(privacyInput).toHaveFocus();

      fireEvent.change(privacyInput, { target: { value: 'https://app.example.com/privacy' } });
      fireEvent.click(screen.getByRole('button', { name: 'save' }));
      expect(termsInput).toHaveFocus();
    });
  });

  describe('withdraw dialog', () => {
    it('focuses cancel first, returns focus to the origin on cancel or Escape, and closes on outside interaction', async () => {
      render(
        <DomainList
          domains={sampleDomains}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      const withdrawButton = screen.getByLabelText('cancel_verification · alice.bsky.social');
      withdrawButton.focus();
      fireEvent.click(withdrawButton);
      const dialog = await screen.findByRole('dialog', { name: 'cancel_verification' });
      expect(within(dialog).getByRole('button', { name: 'cancel' })).toHaveFocus();
      expect(within(dialog).queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole('button', { name: 'cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(withdrawButton).toHaveFocus());

      fireEvent.click(withdrawButton);
      const reopened = await screen.findByRole('dialog', { name: 'cancel_verification' });
      fireEvent.keyDown(reopened, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(withdrawButton).toHaveFocus());

      fireEvent.click(withdrawButton);
      await screen.findByRole('dialog', { name: 'cancel_verification' });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      fireEvent.pointerDown(document.body, { button: 0 });
      fireEvent.click(document.body);
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => expect(withdrawButton).toHaveFocus());
      expect(onWithdraw).not.toHaveBeenCalled();
    });

    it('moves focus to the next selected detail heading after confirming a withdrawal', async () => {
      function Harness() {
        const [domains, setDomains] = useState(sampleDomains);
        return (
          <DomainList
            domains={domains}
            onWithdraw={(domain) => {
              setDomains((prev) => prev.filter((item) => item.domain !== domain));
            }}
            onUpdateSettings={onUpdateSettings}
          />
        );
      }
      render(<Harness />);
      fireEvent.click(screen.getByLabelText('cancel_verification · alice.bsky.social'));
      const dialog = await screen.findByRole('dialog', { name: 'cancel_verification' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'cancel_verification' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'app.example.com' })).toHaveFocus();
      });
    });

    it('moves focus to the add-new button when the last domain is withdrawn', async () => {
      function Harness() {
        const [domains, setDomains] = useState([sampleDomains[0]]);
        return (
          <DomainList
            domains={domains}
            addNewView={<div>add-new-view</div>}
            onWithdraw={(domain) => {
              setDomains((prev) => prev.filter((item) => item.domain !== domain));
            }}
            onUpdateSettings={onUpdateSettings}
          />
        );
      }
      render(<Harness />);
      fireEvent.click(screen.getByLabelText('cancel_verification · alice.bsky.social'));
      const dialog = await screen.findByRole('dialog', { name: 'cancel_verification' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'cancel_verification' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'new_app_registration' })).toHaveFocus();
      });
    });

    it('focuses the detail heading when the origin is disabled while confirming', async () => {
      function Harness() {
        const [loading, setLoading] = useState(false);
        return (
          <DomainList
            domains={sampleDomains}
            loading={loading}
            onWithdraw={() => setLoading(true)}
            onUpdateSettings={onUpdateSettings}
          />
        );
      }
      render(<Harness />);
      fireEvent.click(screen.getByLabelText('cancel_verification · alice.bsky.social'));
      const dialog = await screen.findByRole('dialog', { name: 'cancel_verification' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'cancel_verification' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'alice.bsky.social' })).toHaveFocus();
      });
    });

    it('does not steal focus moved elsewhere while the withdrawn domain disappears later', async () => {
      const { rerender } = render(
        <DomainList
          domains={sampleDomains}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      fireEvent.click(screen.getByLabelText('cancel_verification · alice.bsky.social'));
      const dialog = await screen.findByRole('dialog', { name: 'cancel_verification' });
      fireEvent.click(within(dialog).getByRole('button', { name: 'cancel_verification' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

      const nav = within(screen.getByRole('navigation', { name: 'dashboard_tab' }));
      const otherNavButton = nav.getByRole('button', { name: /app\.example\.com/ });
      otherNavButton.focus();
      expect(otherNavButton).toHaveFocus();

      rerender(
        <DomainList
          domains={[sampleDomains[1]]}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(otherNavButton).toHaveFocus();
    });
  });

  describe('category multiselect combobox', () => {
    const categoryDomain: NetAtpassportVerifyList.Domain = {
      ...sampleDomains[1],
      isPublic: true,
      method: 'file',
      categorySlugs: [],
    };

    it('opens with search focus, exposes listbox semantics, filters, selects with Enter and keeps the popover open', async () => {
      render(
        <DomainList
          domains={[categoryDomain]}
          categories={['social', 'apps/bluesky/moderation']}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      const trigger = screen.getByRole('button', { name: 'category_label' });
      expect(trigger).toHaveTextContent('category_placeholder');
      fireEvent.click(trigger);
      const combo = await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      expect(combo).toHaveFocus();
      const listbox = screen.getByRole('listbox', { name: 'category_label' });
      expect(listbox).toHaveAttribute('aria-multiselectable', 'true');
      expect(combo).toHaveAttribute('aria-controls', listbox.id);
      expect(combo).toHaveAttribute('aria-expanded', 'true');
      const options = within(listbox).getAllByRole('option');
      expect(options.map((option) => option.textContent)).toEqual([
        'Apps / Bluesky / Moderation',
        'Social',
      ]);
      expect(options[0]).toHaveAttribute('aria-selected', 'false');
      expect(options[1]).toHaveAttribute('aria-selected', 'false');
      expect(combo).toHaveAttribute('aria-activedescendant', options[0].id);

      fireEvent.keyDown(combo, { key: 'ArrowDown' });
      expect(combo).toHaveAttribute('aria-activedescendant', options[1].id);
      fireEvent.keyDown(combo, { key: 'ArrowUp' });
      expect(combo).toHaveAttribute('aria-activedescendant', options[0].id);

      fireEvent.change(combo, { target: { value: 'blue' } });
      const filtered = within(listbox).getAllByRole('option');
      expect(filtered).toHaveLength(1);
      expect(filtered[0]).toHaveTextContent('Apps / Bluesky / Moderation');
      expect(combo).toHaveValue('blue');

      fireEvent.keyDown(combo, { key: 'Enter' });
      expect(screen.getByRole('combobox', { name: 'category_search_placeholder' })).toBeInTheDocument();
      expect(combo).toHaveValue('');
      expect(within(listbox).getAllByRole('option')).toHaveLength(2);
      expect(within(listbox).getByRole('option', { name: 'Apps / Bluesky / Moderation' })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('button', { name: 'remove_category_filter' })).toBeInTheDocument();

      fireEvent.keyDown(combo, { key: 'Enter' });
      expect(within(listbox).getByRole('option', { name: 'Apps / Bluesky / Moderation' })).toHaveAttribute('aria-selected', 'false');

      fireEvent.change(combo, { target: { value: 'nothing-matches' } });
      expect(within(listbox).queryAllByRole('option')).toHaveLength(0);
      expect(screen.getByText('filter_no_results')).toBeInTheDocument();
      expect(combo).not.toHaveAttribute('aria-activedescendant');
    });

    it('integrates categories from domains and current values in slug order', async () => {
      const domain: NetAtpassportVerifyList.Domain = {
        ...categoryDomain,
        categorySlugs: ['zeta/current'],
      };
      const otherDomain: NetAtpassportVerifyList.Domain = {
        ...sampleDomains[0],
        categorySlugs: ['alpha/from-domain'],
      };
      render(
        <DomainList
          domains={[domain, otherDomain]}
          categories={['middle/catalog']}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'category_label' }));
      const listbox = await screen.findByRole('listbox', { name: 'category_label' });
      expect(within(listbox).getAllByRole('option').map((option) => option.textContent)).toEqual([
        'Alpha / From Domain',
        'Middle / Catalog',
        'Zeta / Current',
      ]);
      expect(within(listbox).getByRole('option', { name: 'Zeta / Current' })).toHaveAttribute('aria-selected', 'true');
    });

    it('ignores checkbox selection while the Japanese IME is composing', async () => {
      render(
        <DomainList
          domains={[categoryDomain]}
          categories={['social']}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: 'category_label' }));
      const combo = await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      fireEvent.change(combo, { target: { value: 'soc' } });
      fireEvent.compositionStart(combo);
      fireEvent.keyDown(combo, { key: 'Enter' });
      expect(screen.getByRole('option', { name: 'Social' })).toHaveAttribute('aria-selected', 'false');
      expect(screen.getByRole('combobox', { name: 'category_search_placeholder' })).toHaveValue('soc');

      fireEvent.compositionEnd(combo);
      fireEvent.keyDown(combo, { key: 'Enter' });
      expect(screen.getByRole('option', { name: 'Social' })).toHaveAttribute('aria-selected', 'true');
    });

    it('focuses the next/previous remove button after removal and the trigger after clearing', async () => {
      const domain: NetAtpassportVerifyList.Domain = {
        ...categoryDomain,
        categorySlugs: ['apps/bluesky/moderation', 'social', 'tools'],
      };
      render(
        <DomainList
          domains={[domain]}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      const trigger = screen.getByRole('button', { name: 'category_label' });
      const removeButtons = () => screen.getAllByRole('button', { name: 'remove_category_filter' });
      expect(removeButtons()).toHaveLength(3);
      expect(screen.getByText('Tools')).toBeInTheDocument();

      fireEvent.click(removeButtons()[1]);
      await waitFor(() => expect(removeButtons()).toHaveLength(2));
      expect(removeButtons()[1]).toHaveFocus();
      expect(screen.queryByText('Social')).not.toBeInTheDocument();

      fireEvent.click(removeButtons()[1]);
      await waitFor(() => expect(removeButtons()).toHaveLength(1));
      expect(removeButtons()[0]).toHaveFocus();

      fireEvent.click(removeButtons()[0]);
      await waitFor(() => expect(screen.queryAllByRole('button', { name: 'remove_category_filter' })).toHaveLength(0));
      expect(trigger).toHaveFocus();

      fireEvent.click(trigger);
      const combo = await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      fireEvent.keyDown(combo, { key: 'Enter' });
      await waitFor(() => expect(removeButtons()).toHaveLength(1));
      fireEvent.click(screen.getByRole('button', { name: 'clear' }));
      await waitFor(() => expect(screen.queryAllByRole('button', { name: 'remove_category_filter' })).toHaveLength(0));
      expect(trigger).toHaveFocus();
    });

    it('applies the 20-item limit to additions while keeping existing values removable', async () => {
      const twenty = Array.from({ length: 20 }, (_, index) => `cat-${String(index + 1).padStart(2, '0')}`);
      const allCategories = [...twenty, 'cat-21'];
      const domain: NetAtpassportVerifyList.Domain = {
        ...categoryDomain,
        categorySlugs: twenty,
      };
      render(
        <DomainList
          domains={[domain]}
          categories={allCategories}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      expect(screen.getAllByRole('button', { name: 'remove_category_filter' })).toHaveLength(20);
      fireEvent.click(screen.getByRole('button', { name: 'category_label' }));
      const combo = await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      fireEvent.change(combo, { target: { value: 'cat-21' } });
      const limitedOption = screen.getByRole('option', { name: 'Cat 21' });
      expect(limitedOption).toHaveAttribute('aria-disabled', 'true');
      fireEvent.click(limitedOption);
      expect(limitedOption).toHaveAttribute('aria-selected', 'false');
      fireEvent.keyDown(combo, { key: 'Enter' });
      expect(limitedOption).toHaveAttribute('aria-selected', 'false');
      expect(screen.getAllByRole('button', { name: 'remove_category_filter' })).toHaveLength(20);

      fireEvent.keyDown(combo, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
      fireEvent.click(screen.getAllByRole('button', { name: 'remove_category_filter' })[0]);
      await waitFor(() => expect(screen.getAllByRole('button', { name: 'remove_category_filter' })).toHaveLength(19));
      fireEvent.click(screen.getByRole('button', { name: 'category_label' }));
      const reopened = await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      fireEvent.change(reopened, { target: { value: 'cat-21' } });
      expect(screen.getByRole('option', { name: 'Cat 21' })).not.toHaveAttribute('aria-disabled');
    });

    it('keeps existing values displayed and removable beyond 20 items', () => {
      const twentyOne = Array.from({ length: 21 }, (_, index) => `cat-${String(index + 1).padStart(2, '0')}`);
      const domain: NetAtpassportVerifyList.Domain = {
        ...categoryDomain,
        categorySlugs: twentyOne,
      };
      render(
        <DomainList
          domains={[domain]}
          categories={twentyOne}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      expect(screen.getAllByRole('button', { name: 'remove_category_filter' })).toHaveLength(21);
    });

    it('keeps values visible but prevents every write path while disabled', () => {
      const domain: NetAtpassportVerifyList.Domain = {
        ...categoryDomain,
        categorySlugs: ['social'],
      };
      render(
        <DomainList
          domains={[domain]}
          categories={['social']}
          loading
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      expect(screen.getByRole('button', { name: 'category_label' })).toBeDisabled();
      expect(screen.getByText('Social')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'remove_category_filter' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'clear' })).toBeDisabled();
    });

    it('uses Tab boundaries to close from the search-only panel and lets default Tab continue from the trigger', async () => {
      const { rerender } = render(
        <DomainList
          domains={[categoryDomain]}
          categories={['social']}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      const trigger = screen.getByRole('button', { name: 'category_label' });
      fireEvent.click(trigger);
      const combo = await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      expect(combo).toHaveFocus();

      const notPrevented = fireEvent.keyDown(combo, { key: 'Tab' });
      expect(notPrevented).toBe(true);
      expect(trigger).toHaveFocus();
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
      const nextInput = screen.getByLabelText('oauth_client_id_label');
      nextInput.focus();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      expect(nextInput).toHaveFocus();

      fireEvent.click(trigger);
      const reopened = await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      expect(reopened).toHaveFocus();
      const shiftNotPrevented = fireEvent.keyDown(reopened, { key: 'Tab', shiftKey: true });
      expect(shiftNotPrevented).toBe(true);
      expect(trigger).toHaveFocus();
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
      rerender(
        <DomainList
          domains={[categoryDomain]}
          categories={['social']}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
    });

    it('returns focus to the trigger on Escape and restores focus by outside interaction target', async () => {
      render(
        <DomainList
          domains={[categoryDomain]}
          categories={['social']}
          onWithdraw={onWithdraw}
          onUpdateSettings={onUpdateSettings}
        />,
      );
      const trigger = screen.getByRole('button', { name: 'category_label' });
      fireEvent.click(trigger);
      const combo = await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      fireEvent.keyDown(combo, { key: 'Escape' });
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
      await waitFor(() => expect(trigger).toHaveFocus());

      fireEvent.click(trigger);
      await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      fireEvent.click(trigger);
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
      await waitFor(() => expect(trigger).toHaveFocus());

      fireEvent.click(trigger);
      await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      const outsideInput = screen.getByLabelText('app_name_label');
      fireEvent.pointerDown(outsideInput, { button: 0 });
      fireEvent.click(outsideInput);
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
      await waitFor(() => expect(outsideInput).toHaveFocus());

      fireEvent.click(trigger);
      await screen.findByRole('combobox', { name: 'category_search_placeholder' });
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
      fireEvent.pointerDown(document.body, { button: 0 });
      fireEvent.click(document.body);
      await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
      await waitFor(() => expect(trigger).toHaveFocus());
    });
  });
});
