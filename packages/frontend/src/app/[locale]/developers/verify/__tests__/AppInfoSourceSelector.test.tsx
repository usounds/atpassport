// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@/test/utils';
import { AppInfoSourceSelector } from '../AppInfoSourceSelector';

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => (key: string, values?: Record<string, string>) =>
      values?.source ? `${key}:${values.source}` : key,
  };
});

describe('AppInfoSourceSelector', () => {
  const onExternalEnabledChange = vi.fn();
  const onSelectedSourcesChange = vi.fn();
  const onAtStoreOAuthAvailability = vi.fn();
  const onChecking = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('disables controls when domain is blank and shows validationError', () => {
    render(
      <AppInfoSourceSelector
        domain="   "
        method="oauth"
        externalEnabled
        selectedSources={[]}
        validationError="app_info_source_required"
        onExternalEnabledChange={onExternalEnabledChange}
        onSelectedSourcesChange={onSelectedSourcesChange}
        onAtStoreOAuthAvailability={onAtStoreOAuthAvailability}
        onChecking={onChecking}
      />,
    );

    expect(screen.getByRole('switch', { name: 'app_info_external_toggle' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'AT Store' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' })).toBeDisabled();
    expect(screen.getByRole('alert')).toHaveTextContent('app_info_source_required');
  });

  it('selects AT Store and TOKIMEKI Atmosphere, reports hasOAuth, and unchecks cleanly', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ found: true, hasOAuth: true }))
      .mockResolvedValueOnce(Response.json({ found: true }));

    const { rerender } = render(
      <AppInfoSourceSelector
        domain="app.example"
        method="oauth"
        externalEnabled
        selectedSources={[]}
        onExternalEnabledChange={onExternalEnabledChange}
        onSelectedSourcesChange={onSelectedSourcesChange}
        onAtStoreOAuthAvailability={onAtStoreOAuthAvailability}
        onChecking={onChecking}
      />,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'AT Store' }));
    await waitFor(() => {
      expect(onSelectedSourcesChange).toHaveBeenCalledWith(['atstore']);
      expect(onAtStoreOAuthAvailability).toHaveBeenCalledWith(true);
    });

    fireEvent.click(screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' }));
    await waitFor(() => {
      expect(onSelectedSourcesChange).toHaveBeenCalledWith(['atstore', 'tokimeki']);
    });

    rerender(
      <AppInfoSourceSelector
        domain="app.example"
        method="oauth"
        externalEnabled
        selectedSources={['atstore', 'tokimeki']}
        onExternalEnabledChange={onExternalEnabledChange}
        onSelectedSourcesChange={onSelectedSourcesChange}
        onAtStoreOAuthAvailability={onAtStoreOAuthAvailability}
        onChecking={onChecking}
      />,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'AT Store' }));
    expect(onSelectedSourcesChange).toHaveBeenCalledWith(['tokimeki']);
    expect(onAtStoreOAuthAvailability).toHaveBeenCalledWith(false);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('surfaces rate_limited, invalid_domain_format, not_found, server error, and network error messages', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 400 }))
      .mockResolvedValueOnce(Response.json({ found: false }))
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 500 }))
      .mockRejectedValueOnce(new Error('network down'));

    render(
      <AppInfoSourceSelector
        domain="app.example"
        method="file"
        externalEnabled
        selectedSources={[]}
        onExternalEnabledChange={onExternalEnabledChange}
        onSelectedSourcesChange={onSelectedSourcesChange}
        onAtStoreOAuthAvailability={onAtStoreOAuthAvailability}
        onChecking={onChecking}
      />,
    );

    const atstoreCheckbox = screen.getByRole('checkbox', { name: 'AT Store' });
    const tokimekiCheckbox = screen.getByRole('checkbox', { name: 'TOKIMEKI Atmosphere' });

    fireEvent.click(atstoreCheckbox);
    expect(await screen.findByText('rate_limited')).toBeInTheDocument();

    fireEvent.click(atstoreCheckbox);
    expect(await screen.findByText('invalid_domain_format')).toBeInTheDocument();

    fireEvent.click(atstoreCheckbox);
    expect(await screen.findByText('app_info_not_found:AT Store')).toBeInTheDocument();

    fireEvent.click(tokimekiCheckbox);
    expect(await screen.findByText('app_info_lookup_failed:TOKIMEKI Atmosphere')).toBeInTheDocument();

    fireEvent.click(tokimekiCheckbox);
    expect(await screen.findByText('app_info_lookup_failed:TOKIMEKI Atmosphere')).toBeInTheDocument();
  });

  it('aborts in-flight check and resets selected sources when toggled off', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );

    const { rerender } = render(
      <AppInfoSourceSelector
        domain="app.example"
        method="oauth"
        externalEnabled
        selectedSources={['atstore']}
        onExternalEnabledChange={onExternalEnabledChange}
        onSelectedSourcesChange={onSelectedSourcesChange}
        onAtStoreOAuthAvailability={onAtStoreOAuthAvailability}
        onChecking={onChecking}
      />,
    );

    // Uncheck then rerender with controlled empty sources and re-check to start an in-flight request
    fireEvent.click(screen.getByRole('checkbox', { name: 'AT Store' }));
    rerender(
      <AppInfoSourceSelector
        domain="app.example"
        method="oauth"
        externalEnabled
        selectedSources={[]}
        onExternalEnabledChange={onExternalEnabledChange}
        onSelectedSourcesChange={onSelectedSourcesChange}
        onAtStoreOAuthAvailability={onAtStoreOAuthAvailability}
        onChecking={onChecking}
      />,
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'AT Store' }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(1));

    // Toggle external switch OFF while request is pending
    fireEvent.click(screen.getByRole('switch', { name: 'app_info_external_toggle' }));
    expect(onExternalEnabledChange).toHaveBeenCalledWith(false);
    expect(onSelectedSourcesChange).toHaveBeenLastCalledWith([]);
    expect(onAtStoreOAuthAvailability).toHaveBeenLastCalledWith(false);
  });
});
