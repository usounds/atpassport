import { afterEach, describe, expect, it, vi } from 'vitest';
import { AtPassportError } from '@atpassport/client/core';
import { logCallbackError } from '../callback-log';

describe('logCallbackError', () => {
  afterEach(() => vi.restoreAllMocks());
  const spies = () => ({
    warn: vi.spyOn(console, 'warn').mockImplementation(() => {}),
    error: vi.spyOn(console, 'error').mockImplementation(() => {}),
  });

  it('does not log a cancel', () => {
    const { warn, error } = spies();
    logCallbackError('example', new AtPassportError('access_denied', 'cancelled'));
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
  });

  it.each(['missing_state', 'state_mismatch', 'invalid_callback'] as const)(
    'logs %s as a one-line warning without the error object',
    code => {
      const { warn, error } = spies();
      logCallbackError('example', new AtPassportError(code, 'msg'));
      expect(warn).toHaveBeenCalledWith('[%s] callback rejected: %s', 'example', code);
      expect(warn.mock.calls[0]).toHaveLength(3);
      expect(error).not.toHaveBeenCalled();
    },
  );

  it.each(['callback_mismatch', 'invalid_options', 'service_error'] as const)('logs %s as an error', code => {
    const { warn, error } = spies();
    const e = new AtPassportError(code, 'msg');
    logCallbackError('verify', e);
    expect(error).toHaveBeenCalledWith('[%s] parseCallback failed:', 'verify', e);
    expect(warn).not.toHaveBeenCalled();
  });

  it('logs unknown errors as errors', () => {
    const { error } = spies();
    const e = new TypeError('boom');
    logCallbackError('verify', e);
    expect(error).toHaveBeenCalledWith('[%s] parseCallback failed:', 'verify', e);
  });
});
