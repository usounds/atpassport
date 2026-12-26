import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { UpdateCommand } from '@aws-sdk/lib-dynamodb';

const send = vi.fn();
vi.mock('../db', () => ({ db: { send: (...args: unknown[]) => send(...args) } }));

import { CLIENT_IP_HEADER, getClientIp, isRateLimited, resetRateLimit } from '../rate-limit';

describe('isRateLimited (in memory: tests and local development)', () => {
  beforeEach(() => {
    resetRateLimit();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows requests within the limit and rejects the next one', async () => {
    for (let i = 0; i < 5; i++) {
      expect(await isRateLimited('test-ip')).toBe(false);
    }
    expect(await isRateLimited('test-ip')).toBe(true);
  });

  it('counts keys separately', async () => {
    expect(await isRateLimited('a', 1, 1000)).toBe(false);
    expect(await isRateLimited('a', 1, 1000)).toBe(true);
    expect(await isRateLimited('b', 1, 1000)).toBe(false);
  });

  it('resets the count after the window expires', async () => {
    await isRateLimited('test-ip', 1, 1000);
    expect(await isRateLimited('test-ip', 1, 1000)).toBe(true);

    vi.advanceTimersByTime(1001);
    expect(await isRateLimited('test-ip', 1, 1000)).toBe(false);
  });

  it('cleans up old entries when the map grows past 1000', async () => {
    for (let i = 0; i < 1001; i++) {
      await isRateLimited(`old-ip-${i}`, 1, 1000);
    }
    vi.advanceTimersByTime(3000);
    expect(await isRateLimited('trigger-cleanup', 1, 1000)).toBe(false);
    // An old key starts over after cleanup
    expect(await isRateLimited('old-ip-0', 1, 1000)).toBe(false);
  });

  it('never touches DynamoDB', async () => {
    await isRateLimited('x');
    expect(send).not.toHaveBeenCalled();
  });
});

describe('isRateLimited (DynamoDB: production, shared by all instances)', () => {
  beforeEach(() => {
    resetRateLimit();
    send.mockReset();
    vi.stubEnv('NODE_ENV', 'production');
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T00:00:30.000Z'));
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('increments a per-window counter atomically', async () => {
    send.mockResolvedValue({ Attributes: { hits: 1 } });
    expect(await isRateLimited('action:init:ip:1.2.3.4', 15, 60000)).toBe(false);

    const command = send.mock.calls[0][0] as UpdateCommand;
    expect(command).toBeInstanceOf(UpdateCommand);
    const windowStart = Date.parse('2026-12-24T00:00:00.000Z');
    expect(command.input.Key).toEqual({ key: `action:init:ip:1.2.3.4#${windowStart}` });
    expect(command.input.UpdateExpression).toContain('ADD #hits :one');
    expect(command.input.ExpressionAttributeValues?.[':expiresAt']).toBe((windowStart + 120000) / 1000);
  });

  it('allows up to the limit and rejects above it', async () => {
    send.mockResolvedValueOnce({ Attributes: { hits: 15 } });
    expect(await isRateLimited('k', 15, 60000)).toBe(false);
    send.mockResolvedValueOnce({ Attributes: { hits: 16 } });
    expect(await isRateLimited('k', 15, 60000)).toBe(true);
  });

  it('uses a new key in the next window', async () => {
    send.mockResolvedValue({ Attributes: { hits: 1 } });
    await isRateLimited('k', 1, 60000);
    vi.advanceTimersByTime(60000);
    await isRateLimited('k', 1, 60000);
    const keys = send.mock.calls.map(([c]) => (c as UpdateCommand).input.Key?.key);
    expect(keys[0]).not.toBe(keys[1]);
  });

  it('fails open when DynamoDB is unavailable', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    send.mockRejectedValue(new Error('ProvisionedThroughputExceededException'));
    expect(await isRateLimited('k', 1, 60000)).toBe(false);
    expect(error).toHaveBeenCalled();
  });
});

describe('getClientIp', () => {
  beforeEach(() => resetRateLimit());
  afterEach(() => vi.unstubAllEnvs());

  it('prefers the header set by CloudFront over x-forwarded-for', () => {
    const headers = new Headers({ [CLIENT_IP_HEADER]: '203.0.113.7', 'x-forwarded-for': '1.1.1.1' });
    expect(getClientIp(headers)).toBe('203.0.113.7');
  });

  it('ignores a spoofed x-forwarded-for chain when the CloudFront header exists', () => {
    for (const spoof of ['10.0.0.1', `random-${Math.random()}`, '1.1.1.1, 2.2.2.2']) {
      const headers = new Headers({ [CLIENT_IP_HEADER]: '203.0.113.7', 'x-forwarded-for': spoof });
      expect(getClientIp(headers)).toBe('203.0.113.7');
    }
  });

  it('falls back to the first x-forwarded-for entry outside CloudFront', () => {
    expect(getClientIp(new Headers({ 'x-forwarded-for': '198.51.100.1, 10.0.0.1' }))).toBe('198.51.100.1');
  });

  it('returns "anonymous" without any IP header', () => {
    expect(getClientIp(new Headers())).toBe('anonymous');
  });

  it('warns once in production when the CloudFront header is missing', () => {
    vi.stubEnv('NODE_ENV', 'production');
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    getClientIp(new Headers());
    getClientIp(new Headers());
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
