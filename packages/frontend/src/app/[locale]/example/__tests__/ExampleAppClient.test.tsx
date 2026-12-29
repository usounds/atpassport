// @vitest-environment jsdom
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@/test/utils';
import { ExampleAppClient } from '../ExampleAppClient';
import { requestHandleAssist } from '@atpassport/client/core';

const replaceMock = vi.fn();
const pushMock = vi.fn();
const generateAuthUrlMock = vi.fn(() => ({ url: 'https://atpassport.net/en/authentication?cb=1', atpstate: 'st-1' }));
const generateAddUrlMock = vi.fn(() => ({ url: 'https://atpassport.net/en/add?cb=1', atpstate: 'st-2' }));
const resolveCallbackMock = vi.fn();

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
    start = vi.fn().mockResolvedValue(null);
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

vi.mock('@atpassport/client/ui', () => ({
  AtPassportButton: () => <button type="button">v1.1 button</button>,
  AtPassportIcon: () => <span>icon</span>,
  AtPassportUI: {
    en: { title: 'Sign in with @passport', add: 'Register on @passport' },
  },
}));

describe('ExampleAppClient', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'location', {
      value: {
        origin: 'https://atpassport.net',
        pathname: '/en/example',
        hostname: 'atpassport.net',
        protocol: 'https:',
        href: 'https://atpassport.net/en/example',
        search: '',
      },
      configurable: true,
    });
  });

  it('handles custom params, FedCM input assist, login redirect, and add handle flow', async () => {
    vi.mocked(requestHandleAssist).mockResolvedValueOnce({ username: 'alice.bsky.social' } as any);

    render(<ExampleAppClient locale="en" />);

    // Custom params add / edit / remove (CustomParamsEditor renders inside both auth and add panels)
    fireEvent.click(screen.getAllByRole('button', { name: 'add_param' })[0]);
    const keyInputs = screen.getAllByLabelText('param_key');
    expect(keyInputs).toHaveLength(4);
    fireEvent.change(keyInputs[1], { target: { value: 'theme' } });
    fireEvent.change(screen.getAllByLabelText('param_value')[1], { target: { value: 'dark' } });
    fireEvent.click(screen.getAllByLabelText('remove_param')[1]);
    expect(screen.getAllByLabelText('param_key')).toHaveLength(2);

    // FedCM input assist populates field
    fireEvent.click(screen.getByRole('button', { name: /fedcm_input_button/i }));
    await waitFor(() => {
      expect(screen.getByLabelText('fedcm_input_label')).toHaveValue('alice.bsky.social');
    });

    // Redirect login button
    fireEvent.click(screen.getByRole('button', { name: /Sign in with @passport/i }));
    expect(pushMock).toHaveBeenCalledWith('/en/authentication?cb=1');

    // Switch to add tab and trigger add handle redirect
    fireEvent.click(screen.getByRole('tab', { name: 'tab_add' }));
    const addBtn = screen.getByRole('button', { name: 'Register on @passport' });
    expect(addBtn).toBeDisabled();
    fireEvent.change(screen.getByLabelText('register_handle'), { target: { value: 'bob.bsky.social' } });
    expect(addBtn).toBeEnabled();
    fireEvent.click(addBtn);
    expect(pushMock).toHaveBeenCalledWith('/en/add?cb=1');
  });

  it('rejects cross-origin, malformed, protocol-relative, and javascript: redirect URLs', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(<ExampleAppClient locale="en" />);

    generateAuthUrlMock.mockReturnValueOnce({ url: 'https://evil.example/en/authentication', atpstate: 'st-bad-1' });
    fireEvent.click(screen.getByRole('button', { name: /Sign in with @passport/i }));
    expect(pushMock).not.toHaveBeenCalled();

    generateAuthUrlMock.mockReturnValueOnce({ url: 'javascript:alert(1)', atpstate: 'st-bad-2' });
    fireEvent.click(screen.getByRole('button', { name: /Sign in with @passport/i }));
    expect(pushMock).not.toHaveBeenCalled();

    generateAuthUrlMock.mockReturnValueOnce({ url: 'not a valid url', atpstate: 'st-bad-3' });
    fireEvent.click(screen.getByRole('button', { name: /Sign in with @passport/i }));
    expect(pushMock).not.toHaveBeenCalled();

    generateAuthUrlMock.mockReturnValueOnce({ url: 'https://atpassport.net//evil.example', atpstate: 'st-bad-4' });
    fireEvent.click(screen.getByRole('button', { name: /Sign in with @passport/i }));
    expect(pushMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('tab', { name: 'tab_add' }));
    fireEvent.change(screen.getByLabelText('register_handle'), { target: { value: 'bob.bsky.social' } });
    generateAddUrlMock.mockReturnValueOnce({ url: 'https://evil.example/en/add', atpstate: 'st-bad-5' });
    fireEvent.click(screen.getByRole('button', { name: 'Register on @passport' }));
    expect(pushMock).not.toHaveBeenCalled();

    expect(errorSpy).toHaveBeenCalledTimes(5);
    errorSpy.mockRestore();
  });

  it('allows same-origin http redirect on localhost', () => {
    Object.defineProperty(window, 'location', {
      value: {
        origin: 'http://localhost:3001',
        pathname: '/en/example',
        hostname: 'localhost',
        protocol: 'http:',
        href: 'http://localhost:3001/en/example',
        search: '',
      },
      configurable: true,
    });
    generateAuthUrlMock.mockReturnValueOnce({ url: 'http://localhost:3001/en/authentication?cb=1', atpstate: 'st-local' });

    render(<ExampleAppClient locale="en" />);
    fireEvent.click(screen.getByRole('button', { name: /Sign in with @passport/i }));
    expect(pushMock).toHaveBeenCalledWith('/en/authentication?cb=1');
  });

  it('renders callback errors and callback result with reset action', () => {
    const { rerender, unmount } = render(<ExampleAppClient locale="en" initialError="access_denied" />);
    expect(screen.getByTestId('example-callback-error')).toHaveTextContent('cancelled_title');

    rerender(<ExampleAppClient locale="en" initialError="invalid_state" />);
    expect(screen.getByTestId('example-callback-error')).toHaveTextContent('callback_error_title');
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

    expect(screen.getByText('alice.bsky.social')).toBeInTheDocument();
    expect(screen.getByText('did:plc:alice')).toBeInTheDocument();
    expect(screen.getByText('returned_params')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'try_another' }));
    expect(replaceMock).toHaveBeenCalledWith('/en/example');
  });

  it('calls resolveCallback only once under React StrictMode', async () => {
    let resolveDeferred!: (value: unknown) => void;
    resolveCallbackMock.mockImplementationOnce(
      () => new Promise((resolve) => { resolveDeferred = resolve; }),
    );
    Object.defineProperty(window, 'location', {
      value: {
        origin: 'https://atpassport.net',
        pathname: '/en/example',
        hostname: 'atpassport.net',
        protocol: 'https:',
        href: 'https://atpassport.net/en/example?atpboarding=1',
        search: '?atpboarding=1',
      },
      configurable: true,
    });

    render(
      <React.StrictMode>
        <ExampleAppClient locale="en" />
      </React.StrictMode>,
    );

    await waitFor(() => expect(resolveCallbackMock).toHaveBeenCalledTimes(1));

    resolveDeferred({
      source: 'boarding',
      username: 'alice.bsky.social',
      handle: 'alice.bsky.social',
      did: 'did:plc:alice-boarded',
      pdsUrl: null,
      atpstate: null,
      customParams: {},
    });

    expect(await screen.findByText('boarding')).toBeInTheDocument();
    expect(screen.getByText('alice.bsky.social')).toBeInTheDocument();
    expect(screen.getByText('did:plc:alice-boarded')).toBeInTheDocument();
    expect(resolveCallbackMock).toHaveBeenCalledTimes(1);
  });
});
