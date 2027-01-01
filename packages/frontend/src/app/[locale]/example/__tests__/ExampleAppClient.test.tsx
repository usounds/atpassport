// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, fireEvent, waitFor, within } from '@/test/utils';
import { ExampleAppClient } from '../ExampleAppClient';
import { AtPassportError, requestHandleAssist } from '@atpassport/client/core';

const replaceMock = vi.fn();
const pushMock = vi.fn();
const generateAuthUrlMock = vi.fn(() => ({ url: 'https://atpassport.net/en/authentication?cb=1', atpstate: 'st-1' }));
const generateAddUrlMock = vi.fn(() => ({ url: 'https://atpassport.net/en/add?cb=1', atpstate: 'st-2' }));
const resolveCallbackMock = vi.fn();
const startIfRequestedMock = vi.fn(() => false);
const startMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: pushMock }),
  usePathname: () => '/en/example',
}));

vi.mock('next-intl', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next-intl')>();
  return {
    ...actual,
    useTranslations: () => (key: string) => key,
  };
});

vi.mock('@atpassport/client/core', () => ({
  AtPassport: class {
    generateAuthUrl = generateAuthUrlMock;
    generateAddUrl = generateAddUrlMock;
    resolveCallback = resolveCallbackMock;
    startIfRequested = startIfRequestedMock;
    start = startMock;
  },
  AtPassportError: class extends Error {
    code: string;
    constructor(code: string, message: string) {
      super(message);
      this.code = code;
    }
  },
  requestHandleAssist: vi.fn(),
  setAtpstateCookie: vi.fn(),
}));

function setLocation({
  origin = 'https://atpassport.net',
  pathname = '/en/example',
  hostname = 'atpassport.net',
  protocol = 'https:',
}: {
  origin?: string;
  pathname?: string;
  hostname?: string;
  protocol?: string;
} = {}) {
  Object.defineProperty(window, 'location', {
    value: {
      origin,
      pathname,
      hostname,
      protocol,
      href: `${origin}${pathname}`,
      search: '',
    },
    configurable: true,
  });
}

function selectTab(tab: HTMLElement) {
  fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
}

function getRedirectGroup() {
  return screen.getByRole('group', { name: 'redirect_fallback' });
}

function getSdkGroup() {
  return screen.getByRole('group', { name: 'v11_button_label' });
}

describe('ExampleAppClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    startMock.mockReset();
    startMock.mockResolvedValue(null);
    setLocation();
  });

  it('handles custom params, FedCM input assist, login redirect, and add handle flow', async () => {
    vi.mocked(requestHandleAssist).mockResolvedValueOnce({ username: 'alice.bsky.social' } as any);

    render(<ExampleAppClient locale="en" />);

    const authPanel = screen.getByRole('tabpanel');
    const initialKeys = within(authPanel).getAllByLabelText('param_key');
    expect(initialKeys).toHaveLength(1);
    expect(initialKeys[0]).toHaveValue('sample');
    expect(within(authPanel).getAllByLabelText('param_value')[0]).toHaveValue('hello');

    // Custom params add / edit / remove on the selected auth panel
    fireEvent.click(within(authPanel).getByRole('button', { name: 'add_param' }));
    expect(within(authPanel).getAllByLabelText('param_key')).toHaveLength(2);
    fireEvent.change(within(authPanel).getAllByLabelText('param_key')[1], { target: { value: 'theme' } });
    fireEvent.change(within(authPanel).getAllByLabelText('param_value')[1], { target: { value: 'dark' } });
    const removeButtons = within(authPanel).getAllByLabelText('remove_param');
    expect(removeButtons).toHaveLength(2);
    fireEvent.click(removeButtons[1]);
    expect(within(authPanel).getAllByLabelText('param_key')).toHaveLength(1);

    // FedCM input assist populates the visible field and receives the real input
    const fedcmInput = within(authPanel).getByLabelText('fedcm_input_label');
    fireEvent.click(within(authPanel).getByRole('button', { name: 'fedcm_input_button' }));
    await waitFor(() => {
      expect(fedcmInput).toHaveValue('alice.bsky.social');
    });
    expect(requestHandleAssist).toHaveBeenCalledWith(
      expect.objectContaining({
        targetInput: fedcmInput,
        configURL: undefined,
      }),
    );

    // Redirect login button
    fireEvent.click(within(getRedirectGroup()).getByRole('button'));
    expect(pushMock).toHaveBeenCalledWith('/en/authentication?cb=1');

    // Switch to add tab and trigger add handle redirect
    selectTab(screen.getByRole('tab', { name: 'tab_add' }));
    const addPanel = screen.getByRole('tabpanel');
    expect(addPanel).not.toBe(authPanel);
    const addBtn = within(addPanel).getByRole('button', { name: 'Add handle to atpassport' });
    expect(addBtn).toBeDisabled();
    fireEvent.change(within(addPanel).getByLabelText('register_handle'), { target: { value: 'bob.bsky.social' } });
    expect(addBtn).toBeEnabled();
    fireEvent.click(addBtn);
    expect(pushMock).toHaveBeenCalledWith('/en/add?cb=1');
  });

  it('rejects cross-origin, malformed, protocol-relative, and javascript: redirect URLs', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ExampleAppClient locale="en" />);

    generateAuthUrlMock.mockReturnValueOnce({ url: 'https://evil.example/en/authentication', atpstate: 'st-bad-1' });
    fireEvent.click(within(getRedirectGroup()).getByRole('button'));
    expect(pushMock).not.toHaveBeenCalled();

    generateAuthUrlMock.mockReturnValueOnce({ url: 'javascript:alert(1)', atpstate: 'st-bad-2' });
    fireEvent.click(within(getRedirectGroup()).getByRole('button'));
    expect(pushMock).not.toHaveBeenCalled();

    generateAuthUrlMock.mockReturnValueOnce({ url: 'not a valid url', atpstate: 'st-bad-3' });
    fireEvent.click(within(getRedirectGroup()).getByRole('button'));
    expect(pushMock).not.toHaveBeenCalled();

    generateAuthUrlMock.mockReturnValueOnce({ url: 'https://atpassport.net//evil.example', atpstate: 'st-bad-4' });
    fireEvent.click(within(getRedirectGroup()).getByRole('button'));
    expect(pushMock).not.toHaveBeenCalled();

    selectTab(screen.getByRole('tab', { name: 'tab_add' }));
    const addPanel = screen.getByRole('tabpanel');
    fireEvent.change(within(addPanel).getByLabelText('register_handle'), { target: { value: 'bob.bsky.social' } });
    generateAddUrlMock.mockReturnValueOnce({ url: 'https://evil.example/en/add', atpstate: 'st-bad-5' });
    fireEvent.click(within(addPanel).getByRole('button', { name: 'Add handle to atpassport' }));
    expect(pushMock).not.toHaveBeenCalled();

    expect(errorSpy).toHaveBeenCalledTimes(5);
    errorSpy.mockRestore();
  });

  it('allows same-origin http redirect on localhost', () => {
    setLocation({
      origin: 'http://localhost:3001',
      pathname: '/en/example',
      hostname: 'localhost',
      protocol: 'http:',
    });
    generateAuthUrlMock.mockReturnValueOnce({ url: 'http://localhost:3001/en/authentication?cb=1', atpstate: 'st-local' });

    render(<ExampleAppClient locale="en" />);
    fireEvent.click(within(getRedirectGroup()).getByRole('button'));
    expect(pushMock).toHaveBeenCalledWith('/en/authentication?cb=1');
  });

  it('renders callback errors and callback result with reset action', async () => {
    const { rerender, unmount } = render(<ExampleAppClient locale="en" initialError="access_denied" />);
    const statusHost = screen.getByRole('status');
    const cancelAlert = within(statusHost).getByTestId('example-callback-error');
    expect(cancelAlert).toHaveTextContent('cancelled_title');
    expect(cancelAlert).toHaveTextContent('cancelled_message');
    expect(cancelAlert).toHaveTextContent('code: access_denied');
    expect(screen.getByRole('alert')).toBeEmptyDOMElement();

    // Updating the notification must not move focus.
    const handleInput = screen.getByLabelText('fedcm_input_label');
    handleInput.focus();
    rerender(<ExampleAppClient locale="en" initialError="invalid_state" />);
    expect(handleInput).toHaveFocus();
    const alertHost = screen.getByRole('alert');
    const errorAlert = within(alertHost).getByTestId('example-callback-error');
    expect(errorAlert).toHaveTextContent('callback_error_title');
    expect(errorAlert).toHaveTextContent('code: invalid_state');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    unmount();

    render(
      <ExampleAppClient
        locale="en"
        initialResult={{
          username: 'alice.bsky.social',
          did: 'did:plc:alice',
          pdsUrl: 'https://bsky.social',
          atpstate: 'st-1',
          customParams: { sample: 'hello' },
        }}
      />,
    );

    expect(screen.getByRole('heading', { name: 'result' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByTestId('example-callback-error')).not.toBeInTheDocument();

    const resultTable = screen.getByRole('table', { name: 'result' });
    const rowHeaders = within(resultTable).getAllByRole('rowheader');
    expect(rowHeaders.map((cell) => cell.textContent)).toEqual(['username', 'did', 'pdsurl', 'atpstate']);
    expect(within(resultTable).getByText('alice.bsky.social')).toBeInTheDocument();
    expect(within(resultTable).getByText('did:plc:alice')).toBeInTheDocument();

    const paramsTable = screen.getByRole('table', { name: 'returned_params' });
    expect(within(paramsTable).getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'param_key',
      'param_value',
    ]);
    expect(within(paramsTable).getByText('sample')).toBeInTheDocument();
    expect(within(paramsTable).getByText('hello')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'try_another' }));
    expect(replaceMock).toHaveBeenCalledWith('/en/example');
    expect(screen.queryByRole('heading', { name: 'result' })).not.toBeInTheDocument();
    await waitFor(() => {
      const authTab = screen.getByRole('tab', { name: 'tab_auth' });
      expect(authTab).toHaveAttribute('aria-selected', 'true');
      expect(authTab).toHaveFocus();
    });
  });

  it('hides the returned parameters table when customParams is empty', () => {
    render(
      <ExampleAppClient
        locale="en"
        initialResult={{
          username: 'alice.bsky.social',
          did: 'did:plc:alice',
          pdsUrl: 'https://bsky.social',
          atpstate: null,
          customParams: {},
        }}
      />,
    );

    expect(screen.getAllByRole('table')).toHaveLength(1);
    expect(screen.queryByRole('heading', { name: 'returned_params' })).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'returned_params' })).not.toBeInTheDocument();
  });

  it('supports keyboard navigation between tabs with roving focus', async () => {
    render(<ExampleAppClient locale="en" />);
    const authTab = screen.getByRole('tab', { name: 'tab_auth' });
    const addTab = screen.getByRole('tab', { name: 'tab_add' });
    expect(authTab).toHaveAttribute('aria-selected', 'true');
    authTab.focus();
    expect(authTab).toHaveFocus();

    fireEvent.keyDown(authTab, { key: 'ArrowRight' });
    await waitFor(() => {
      expect(addTab).toHaveFocus();
      expect(addTab).toHaveAttribute('aria-selected', 'true');
    });
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', addTab.id);

    fireEvent.keyDown(addTab, { key: 'ArrowLeft' });
    await waitFor(() => {
      expect(authTab).toHaveFocus();
      expect(authTab).toHaveAttribute('aria-selected', 'true');
    });

    fireEvent.keyDown(authTab, { key: 'End' });
    await waitFor(() => {
      expect(addTab).toHaveFocus();
      expect(addTab).toHaveAttribute('aria-selected', 'true');
    });

    fireEvent.keyDown(addTab, { key: 'Home' });
    await waitFor(() => {
      expect(authTab).toHaveFocus();
      expect(authTab).toHaveAttribute('aria-selected', 'true');
    });
  });

  it('keeps both panels mounted with unique ids and preserves values across tab switches', async () => {
    render(<ExampleAppClient locale="en" />);
    const authTab = screen.getByRole('tab', { name: 'tab_auth' });
    const addTab = screen.getByRole('tab', { name: 'tab_add' });
    const authPanel = document.getElementById(authTab.getAttribute('aria-controls')!)!;
    const addPanel = document.getElementById(addTab.getAttribute('aria-controls')!)!;

    expect(authPanel).toBeVisible();
    expect(addPanel).toHaveAttribute('hidden');
    expect(addPanel).not.toBeVisible();
    expect(screen.getAllByRole('tabpanel')).toHaveLength(1);

    const authInput = within(authPanel).getByLabelText('fedcm_input_label');
    fireEvent.change(authInput, { target: { value: 'alice.bsky.social' } });
    fireEvent.change(within(authPanel).getAllByLabelText('param_value')[0], {
      target: { value: 'world' },
    });

    const allInputIds = Array.from(document.querySelectorAll('input[id]')).map((el) => el.id);
    expect(new Set(allInputIds).size).toBe(allInputIds.length);
    const authKeyIds = Array.from(authPanel.querySelectorAll('input[id*="param-key"]')).map((el) => el.id);
    const addKeyIds = Array.from(addPanel.querySelectorAll('input[id*="param-key"]')).map((el) => el.id);
    expect(authKeyIds).toHaveLength(1);
    expect(addKeyIds).toHaveLength(1);
    expect(authKeyIds[0]).not.toBe(addKeyIds[0]);

    const sdkButton = within(getSdkGroup()).getByRole('button');

    selectTab(addTab);
    expect(authPanel).toHaveAttribute('hidden');
    expect(addPanel).toBeVisible();
    const registerInput = within(addPanel).getByLabelText('register_handle');
    fireEvent.change(registerInput, { target: { value: 'bob.bsky.social' } });
    expect(within(addPanel).getAllByLabelText('param_key')).toHaveLength(1);
    fireEvent.click(within(addPanel).getByRole('button', { name: 'add_param' }));
    await waitFor(() => {
      expect(within(addPanel).getAllByLabelText('param_key')[1]).toHaveFocus();
    });

    selectTab(authTab);
    expect(within(authPanel).getByLabelText('fedcm_input_label')).toBe(authInput);
    expect(authInput).toHaveValue('alice.bsky.social');
    expect(within(authPanel).getAllByLabelText('param_value')[0]).toHaveValue('world');
    expect(within(getSdkGroup()).getByRole('button')).toBe(sdkButton);
    expect(within(addPanel).getByLabelText('register_handle')).toBe(registerInput);
    expect(registerInput).toHaveValue('bob.bsky.social');
    expect(within(addPanel).getAllByLabelText('param_key')).toHaveLength(2);
  });

  it('moves focus on parameter add and delete', async () => {
    render(<ExampleAppClient locale="en" />);
    const authPanel = screen.getByRole('tabpanel');
    const addButton = within(authPanel).getByRole('button', { name: 'add_param' });

    fireEvent.click(addButton);
    let keys = within(authPanel).getAllByLabelText('param_key');
    await waitFor(() => expect(keys[1]).toHaveFocus());

    fireEvent.click(addButton);
    keys = within(authPanel).getAllByLabelText('param_key');
    expect(keys).toHaveLength(3);
    await waitFor(() => expect(keys[2]).toHaveFocus());

    // Middle delete focuses the next remaining row.
    const thirdKey = keys[2];
    fireEvent.click(within(authPanel).getAllByLabelText('remove_param')[1]);
    await waitFor(() => expect(thirdKey).toHaveFocus());
    expect(within(authPanel).getAllByLabelText('param_key')).toHaveLength(2);

    // Deleting the last row focuses the previous row.
    const firstKey = within(authPanel).getAllByLabelText('param_key')[0];
    fireEvent.click(within(authPanel).getAllByLabelText('remove_param')[1]);
    await waitFor(() => expect(firstKey).toHaveFocus());
    expect(within(authPanel).getAllByLabelText('param_key')).toHaveLength(1);

    // Deleting the final row focuses the add button.
    fireEvent.click(within(authPanel).getByLabelText('remove_param'));
    await waitFor(() => expect(addButton).toHaveFocus());
    expect(within(authPanel).queryAllByLabelText('param_key')).toHaveLength(0);
  });

  it('keeps SDK pending state across tab switches and applies selection without leaving the add tab', async () => {
    let resolveStart!: (value: unknown) => void;
    const pending = new Promise((resolve) => {
      resolveStart = resolve;
    });
    startMock.mockReturnValueOnce(pending);

    render(<ExampleAppClient locale="en" />);
    const authPanel = screen.getByRole('tabpanel');
    fireEvent.click(within(authPanel).getByRole('button', { name: 'add_param' }));
    const keyInputs = within(authPanel).getAllByLabelText('param_key');
    fireEvent.change(keyInputs[1], { target: { value: 'theme' } });
    fireEvent.change(within(authPanel).getAllByLabelText('param_value')[1], { target: { value: 'dark' } });

    const sdkButton = within(getSdkGroup()).getByRole('button');
    fireEvent.click(sdkButton);
    await waitFor(() => expect(sdkButton).toBeDisabled());
    expect(startMock).toHaveBeenCalledTimes(1);
    expect(startMock).toHaveBeenCalledWith(
      expect.objectContaining({
        customParams: { sample: 'hello', theme: 'dark' },
      }),
    );

    const authTab = screen.getByRole('tab', { name: 'tab_auth' });
    const addTab = screen.getByRole('tab', { name: 'tab_add' });
    selectTab(addTab);
    expect(addTab).toHaveFocus();
    expect(screen.queryByRole('group', { name: 'v11_button_label' })).not.toBeInTheDocument();

    selectTab(authTab);
    const sdkButtonAgain = within(getSdkGroup()).getByRole('button');
    expect(sdkButtonAgain).toBe(sdkButton);
    expect(sdkButtonAgain).toBeDisabled();
    expect(startMock).toHaveBeenCalledTimes(1);

    selectTab(addTab);
    expect(addTab).toHaveFocus();
    await act(async () => {
      resolveStart({ username: 'carol.bsky.social', did: 'did:plc:carol', token: 'tok' });
      await pending;
    });
    await waitFor(() => expect(sdkButton).toBeEnabled());
    expect(addTab).toHaveAttribute('aria-selected', 'true');
    expect(addTab).toHaveFocus();

    selectTab(authTab);
    await waitFor(() => {
      expect(within(screen.getByRole('tabpanel')).getByLabelText('fedcm_input_label')).toHaveValue(
        'carol.bsky.social',
      );
    });
    expect(within(getSdkGroup()).getByRole('button')).toBe(sdkButton);
  });

  it('prefers SDK errors over initial callback errors', async () => {
    startMock.mockRejectedValueOnce(new AtPassportError('invalid_token', 'sdk failed'));
    render(<ExampleAppClient locale="en" initialError="invalid_state" />);

    expect(within(screen.getByRole('alert')).getByTestId('example-callback-error')).toHaveTextContent(
      'code: invalid_state',
    );

    fireEvent.click(within(getSdkGroup()).getByRole('button'));
    await waitFor(() => {
      expect(within(screen.getByRole('alert')).getByTestId('example-callback-error')).toHaveTextContent(
        'code: invalid_token',
      );
    });
  });

  it('calls startIfRequested once under React StrictMode', async () => {
    render(
      <React.StrictMode>
        <ExampleAppClient locale="en" />
      </React.StrictMode>,
    );

    await waitFor(() => expect(startIfRequestedMock).toHaveBeenCalledTimes(1));
    expect(startIfRequestedMock).toHaveBeenCalledWith({ customParams: { sample: 'hello' } });
    const sdkGroup = await screen.findByRole('group', { name: 'v11_button_label' });
    expect(within(sdkGroup).getByRole('button')).toBeInTheDocument();
  });
});
