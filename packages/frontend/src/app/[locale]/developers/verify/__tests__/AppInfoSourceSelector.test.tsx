// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@/test/utils';
import type { ComponentProps } from 'react';
import { AppInfoSourceSelector } from '../AppInfoSourceSelector';

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => (key: string, values?: Record<string, string>) =>
      values?.source ? `${key}:${values.source}` : key,
  };
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('AppInfoSourceSelector', () => {
  const onExternalEnabledChange = vi.fn();
  const onSelectedSourcesChange = vi.fn();
  const onAtStoreOAuthAvailability = vi.fn();
  const onChecking = vi.fn();

  type SelectorProps = ComponentProps<typeof AppInfoSourceSelector>;

  const defaultProps: SelectorProps = {
    domain: 'app.example',
    method: 'oauth',
    externalEnabled: true,
    selectedSources: [],
    onExternalEnabledChange,
    onSelectedSourcesChange,
    onAtStoreOAuthAvailability,
    onChecking,
  };

  const renderSelector = (overrides: Partial<SelectorProps> = {}) =>
    render(<AppInfoSourceSelector {...defaultProps} {...overrides} />);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('exposes switch and source checkboxes by role/name and reflects checked state', () => {
    renderSelector({ selectedSources: ['atstore'] });

    expect(screen.getByRole('switch', { name: 'app_info_external_toggle' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'source_tokimeki' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: 'source_tokimeki' })).toBeEnabled();
  });

  it('hides checkboxes while external retrieval is off and resets sources when turned off', () => {
    const { rerender } = renderSelector({ externalEnabled: false, selectedSources: [] });

    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'app_info_external_toggle' }));
    expect(onExternalEnabledChange).toHaveBeenLastCalledWith(true);
    expect(onSelectedSourcesChange).not.toHaveBeenCalled();

    rerender(
      <AppInfoSourceSelector
        {...defaultProps}
        externalEnabled
        selectedSources={['atstore', 'tokimeki']}
      />,
    );

    fireEvent.click(screen.getByRole('switch', { name: 'app_info_external_toggle' }));
    expect(onExternalEnabledChange).toHaveBeenLastCalledWith(false);
    expect(onSelectedSourcesChange).toHaveBeenLastCalledWith([]);
    expect(onAtStoreOAuthAvailability).toHaveBeenLastCalledWith(false);
  });

  it('disables controls when domain is blank or parent is disabled and associates the group error', () => {
    const { rerender } = renderSelector({
      domain: '   ',
      externalEnabled: true,
      selectedSources: [],
      validationError: 'app_info_source_required',
    });

    const toggle = screen.getByRole('switch', { name: 'app_info_external_toggle' });
    const atstore = screen.getByRole('checkbox', { name: 'at-store' });
    const tokimeki = screen.getByRole('checkbox', { name: 'source_tokimeki' });

    expect(toggle).toBeDisabled();
    expect(atstore).toBeDisabled();
    expect(tokimeki).toBeDisabled();

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('app_info_source_required');
    expect(alert).toHaveAttribute('id');
    expect(screen.getByRole('group', { name: 'app_info_external_toggle' })).toHaveAccessibleDescription(
      'app_info_source_required',
    );
    expect(atstore).toHaveAccessibleDescription('app_info_source_required');
    expect(tokimeki).toHaveAccessibleDescription('app_info_source_required');
    expect(atstore).not.toHaveAttribute('aria-invalid', 'true');

    rerender(
      <AppInfoSourceSelector
        {...defaultProps}
        domain="app.example"
        disabled
        validationError={null}
      />,
    );
    expect(screen.getByRole('switch', { name: 'app_info_external_toggle' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'at-store' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: 'source_tokimeki' })).toBeDisabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('selects at-store and TOKIMEKI Apps, reports hasOAuth, and unchecks cleanly', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(Response.json({ found: true, hasOAuth: true }))
      .mockResolvedValueOnce(Response.json({ found: true }));

    const { rerender } = renderSelector();

    fireEvent.click(screen.getByRole('checkbox', { name: 'at-store' }));
    await waitFor(() => {
      expect(onSelectedSourcesChange).toHaveBeenCalledWith(['atstore']);
      expect(onAtStoreOAuthAvailability).toHaveBeenCalledWith(true);
    });

    fireEvent.click(screen.getByRole('checkbox', { name: 'source_tokimeki' }));
    await waitFor(() => {
      expect(onSelectedSourcesChange).toHaveBeenCalledWith(['atstore', 'tokimeki']);
    });

    rerender(
      <AppInfoSourceSelector
        {...defaultProps}
        selectedSources={['atstore', 'tokimeki']}
      />,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: 'at-store' }));
    expect(onSelectedSourcesChange).toHaveBeenCalledWith(['tokimeki']);
    expect(onAtStoreOAuthAvailability).toHaveBeenCalledWith(false);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('unchecking a selected source reports removal without requesting and resets at-store availability', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    renderSelector({ selectedSources: ['atstore', 'tokimeki'] });

    fireEvent.click(screen.getByRole('checkbox', { name: 'at-store' }));

    expect(onSelectedSourcesChange).toHaveBeenCalledWith(['tokimeki']);
    expect(onAtStoreOAuthAvailability).toHaveBeenCalledWith(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('marks only the pending source busy, disables it, and announces fetching', async () => {
    const pending = new Map<string, ReturnType<typeof deferred<Response>>>();
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      const body = JSON.parse(String(init?.body)) as { source: string };
      const request = deferred<Response>();
      pending.set(body.source, request);
      return request.promise;
    });

    renderSelector();

    const toggle = screen.getByRole('switch', { name: 'app_info_external_toggle' });
    const atstore = screen.getByRole('checkbox', { name: 'at-store' });
    const tokimeki = screen.getByRole('checkbox', { name: 'source_tokimeki' });

    fireEvent.click(atstore);

    await waitFor(() => expect(atstore).toBeDisabled());
    expect(atstore).toHaveAttribute('aria-busy', 'true');
    expect(atstore).toHaveAttribute('aria-checked', 'false');
    expect(tokimeki).toBeEnabled();
    expect(tokimeki).not.toHaveAttribute('aria-busy', 'true');
    expect(toggle).toBeDisabled();

    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('fetching');
    expect(status.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    await waitFor(() => expect(onChecking).toHaveBeenLastCalledWith(true));

    await act(async () => {
      pending.get('atstore')!.resolve(Response.json({ found: true, hasOAuth: true }));
      await Promise.resolve();
    });

    await waitFor(() => expect(onSelectedSourcesChange).toHaveBeenCalledWith(['atstore']));
    await waitFor(() => expect(atstore).toBeEnabled());
    expect(atstore).not.toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(toggle).toBeEnabled();
    expect(onAtStoreOAuthAvailability).toHaveBeenCalledWith(true);
    expect(onChecking).toHaveBeenLastCalledWith(false);
  });

  it('runs per-source lookups concurrently and applies results in source order', async () => {
    const pending = new Map<string, ReturnType<typeof deferred<Response>>>();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      const body = JSON.parse(String(init?.body)) as { source: string };
      const request = deferred<Response>();
      pending.set(body.source, request);
      return request.promise;
    });

    renderSelector();

    const atstore = screen.getByRole('checkbox', { name: 'at-store' });
    const tokimeki = screen.getByRole('checkbox', { name: 'source_tokimeki' });

    fireEvent.click(atstore);
    fireEvent.click(tokimeki);

    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      expect(atstore).toBeDisabled();
      expect(tokimeki).toBeDisabled();
    });
    expect(atstore).toHaveAttribute('aria-busy', 'true');
    expect(tokimeki).toHaveAttribute('aria-busy', 'true');
    expect(screen.getAllByRole('status')).toHaveLength(2);
    expect(onChecking).toHaveBeenLastCalledWith(true);

    await act(async () => {
      pending.get('tokimeki')!.resolve(Response.json({ found: true }));
      await Promise.resolve();
    });
    await waitFor(() => expect(onSelectedSourcesChange).toHaveBeenCalledWith(['tokimeki']));
    expect(screen.getAllByRole('status')).toHaveLength(1);

    await act(async () => {
      pending.get('atstore')!.resolve(Response.json({ found: true, hasOAuth: false }));
      await Promise.resolve();
    });

    await waitFor(() =>
      expect(onSelectedSourcesChange).toHaveBeenLastCalledWith(['atstore', 'tokimeki']),
    );
    expect(onAtStoreOAuthAvailability).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(onChecking).toHaveBeenLastCalledWith(false);
  });

  it('surfaces rate_limited, invalid_domain_format, not_found, server error, and network error messages', async () => {
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 429 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 400 }))
      .mockResolvedValueOnce(Response.json({ found: false }))
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 500 }))
      .mockRejectedValueOnce(new Error('network down'));

    renderSelector({
      method: 'file',
      validationError: 'app_info_source_required',
    });

    const atstoreCheckbox = screen.getByRole('checkbox', { name: 'at-store' });
    const tokimekiCheckbox = screen.getByRole('checkbox', { name: 'source_tokimeki' });

    fireEvent.click(atstoreCheckbox);
    const rateLimited = await screen.findByText('rate_limited');
    expect(rateLimited).toHaveAttribute('role', 'alert');
    expect(atstoreCheckbox).toHaveAttribute('aria-invalid', 'true');
    expect(atstoreCheckbox).not.toBeChecked();
    expect(tokimekiCheckbox).not.toHaveAttribute('aria-invalid', 'true');
    const describedBy = (atstoreCheckbox.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean);
    expect(describedBy).toHaveLength(2);
    expect(describedBy.map((id) => document.getElementById(id)?.textContent)).toEqual([
      'rate_limited',
      'app_info_source_required',
    ]);
    expect(atstoreCheckbox).toHaveAccessibleDescription(
      'rate_limited app_info_source_required',
    );

    fireEvent.click(atstoreCheckbox);
    expect(await screen.findByText('invalid_domain_format')).toBeInTheDocument();

    fireEvent.click(atstoreCheckbox);
    expect(await screen.findByText('app_info_not_found:at-store')).toBeInTheDocument();

    fireEvent.click(tokimekiCheckbox);
    expect(await screen.findByText('app_info_lookup_failed:source_tokimeki')).toBeInTheDocument();
    expect(tokimekiCheckbox).toHaveAttribute('aria-invalid', 'true');

    fireEvent.click(tokimekiCheckbox);
    expect(await screen.findByText('app_info_lookup_failed:source_tokimeki')).toBeInTheDocument();
  });

  it('aborts a pending lookup after 15 seconds and reports a lookup failure', async () => {
    vi.useFakeTimers();
    try {
      let aborted = false;
      vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true;
            reject(new DOMException('Aborted', 'AbortError'));
          });
        });
      });

      renderSelector();
      const atstore = screen.getByRole('checkbox', { name: 'at-store' });

      await act(async () => {
        fireEvent.click(atstore);
        await Promise.resolve();
      });

      expect(atstore).toHaveAttribute('aria-busy', 'true');
      expect(aborted).toBe(false);

      await act(async () => {
        await vi.advanceTimersByTimeAsync(15000);
      });

      expect(aborted).toBe(true);
      expect(screen.getByText('app_info_lookup_failed:at-store')).toBeInTheDocument();
      expect(atstore).toBeEnabled();
      expect(atstore).not.toHaveAttribute('aria-busy', 'true');
      expect(onSelectedSourcesChange).not.toHaveBeenCalled();
      expect(onChecking).toHaveBeenLastCalledWith(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('aborts on unmount and ignores a late response', async () => {
    const pending = deferred<Response>();
    let signalAborted = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation((_input, init) => {
      init?.signal?.addEventListener('abort', () => {
        signalAborted = true;
      });
      return pending.promise;
    });

    const { unmount } = renderSelector();
    const atstore = screen.getByRole('checkbox', { name: 'at-store' });

    fireEvent.click(atstore);
    await waitFor(() => expect(atstore).toHaveAttribute('aria-busy', 'true'));

    unmount();
    expect(signalAborted).toBe(true);
    expect(onChecking).toHaveBeenLastCalledWith(false);

    await act(async () => {
      pending.resolve(Response.json({ found: true, hasOAuth: true }));
      await Promise.resolve();
    });

    expect(onSelectedSourcesChange).not.toHaveBeenCalled();
    expect(onAtStoreOAuthAvailability).not.toHaveBeenCalled();
  });

  it('gives switch and checkbox labels min-h-11 full-row hit areas linked to their controls', () => {
    renderSelector({ selectedSources: ['atstore'] });

    const toggle = screen.getByRole('switch', { name: 'app_info_external_toggle' });
    const switchLabel = screen.getByText('app_info_external_toggle');
    expect(switchLabel.tagName).toBe('LABEL');
    expect(switchLabel).toHaveAttribute('for', toggle.id);
    expect(switchLabel).toHaveClass('min-h-11', 'py-2.5', 'before:absolute', 'before:inset-0');
    expect(switchLabel.parentElement).toHaveClass('relative');
    expect(toggle).toHaveClass('relative', 'z-10');

    for (const name of ['at-store', 'source_tokimeki']) {
      const checkbox = screen.getByRole('checkbox', { name });
      const label = screen.getByText(name);
      expect(label.tagName).toBe('LABEL');
      expect(label).toHaveAttribute('for', checkbox.id);
      expect(label).toHaveClass('min-h-11', 'py-2.5', 'before:absolute', 'before:inset-0');
      expect(label.parentElement).toHaveClass('relative');
      expect(checkbox).toHaveClass('relative', 'z-10');
    }
  });

  it('toggles the switch and checkboxes through their labels', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(Response.json({ found: true })));

    const { rerender } = renderSelector({ externalEnabled: false, selectedSources: [] });
    fireEvent.click(screen.getByText('app_info_external_toggle'));
    expect(onExternalEnabledChange).toHaveBeenLastCalledWith(true);

    rerender(<AppInfoSourceSelector {...defaultProps} externalEnabled selectedSources={[]} />);

    fireEvent.click(screen.getByText('at-store'));
    await waitFor(() => expect(onSelectedSourcesChange).toHaveBeenCalledWith(['atstore']));
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText('source_tokimeki'));
    await waitFor(() =>
      expect(onSelectedSourcesChange).toHaveBeenLastCalledWith(['atstore', 'tokimeki']),
    );
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByText('app_info_external_toggle'));
    expect(onExternalEnabledChange).toHaveBeenLastCalledWith(false);
    expect(onSelectedSourcesChange).toHaveBeenLastCalledWith([]);
  });

  it('ignores label clicks when disabled, checking, or the domain is empty', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const { rerender } = renderSelector({ disabled: true, externalEnabled: true, selectedSources: [] });
    fireEvent.click(screen.getByText('app_info_external_toggle'));
    fireEvent.click(screen.getByText('at-store'));
    fireEvent.click(screen.getByText('source_tokimeki'));
    expect(onExternalEnabledChange).not.toHaveBeenCalled();
    expect(onSelectedSourcesChange).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();

    rerender(
      <AppInfoSourceSelector {...defaultProps} domain="   " externalEnabled selectedSources={[]} />,
    );
    fireEvent.click(screen.getByText('app_info_external_toggle'));
    fireEvent.click(screen.getByText('at-store'));
    expect(onExternalEnabledChange).not.toHaveBeenCalled();
    expect(onSelectedSourcesChange).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();

    const pending = deferred<Response>();
    fetchSpy.mockImplementation(() => pending.promise);
    rerender(
      <AppInfoSourceSelector {...defaultProps} domain="app.example" externalEnabled selectedSources={[]} />,
    );
    const atstore = screen.getByRole('checkbox', { name: 'at-store' });
    fireEvent.click(atstore);
    await waitFor(() => expect(atstore).toHaveAttribute('aria-busy', 'true'));
    expect(atstore).toBeDisabled();
    expect(screen.getByRole('switch', { name: 'app_info_external_toggle' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('fetching');

    fireEvent.click(screen.getByText('app_info_external_toggle'));
    fireEvent.click(screen.getByText('at-store'));
    expect(onExternalEnabledChange).not.toHaveBeenCalled();
    expect(onSelectedSourcesChange).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(Response.json({ found: true }));
      await Promise.resolve();
    });
    await waitFor(() => expect(onSelectedSourcesChange).toHaveBeenCalledWith(['atstore']));
    expect(screen.getByRole('switch', { name: 'app_info_external_toggle' })).toBeEnabled();
  });

  it('preserves aria-busy, aria-invalid, aria-describedby, role alert, and role status contracts', async () => {
    const pending = deferred<Response>();
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => pending.promise);
    renderSelector({ validationError: 'app_info_source_required', selectedSources: [] });

    const group = screen.getByRole('group', { name: 'app_info_external_toggle' });
    const validationAlert = screen.getByRole('alert');
    expect(validationAlert).toHaveTextContent('app_info_source_required');
    expect(group).toHaveAttribute('aria-describedby', validationAlert.id);

    const atstore = screen.getByRole('checkbox', { name: 'at-store' });
    expect(atstore).toHaveAttribute('aria-describedby', validationAlert.id);

    fireEvent.click(atstore);
    await waitFor(() => expect(atstore).toHaveAttribute('aria-busy', 'true'));
    expect(screen.getByRole('status')).toHaveTextContent('fetching');
    expect(atstore).toBeDisabled();

    await act(async () => {
      pending.resolve(new Response(JSON.stringify({}), { status: 400 }));
      await Promise.resolve();
    });
    await waitFor(() => expect(atstore).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText('invalid_domain_format')).toHaveAttribute('role', 'alert');
    const describedBy = (atstore.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .filter(Boolean);
    expect(describedBy).toHaveLength(2);
    expect(describedBy.map((id) => document.getElementById(id)?.textContent)).toEqual([
      'invalid_domain_format',
      'app_info_source_required',
    ]);
  });
});
