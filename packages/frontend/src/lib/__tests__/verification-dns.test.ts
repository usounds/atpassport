import { beforeEach, describe, expect, it, vi } from 'vitest';
import { verifyDnsTxt } from '../verification-dns';

const { resolveTxt } = vi.hoisted(() => ({ resolveTxt: vi.fn() }));
vi.mock('node:dns/promises', () => ({
  Resolver: class { resolveTxt = resolveTxt; },
}));

describe('DNS ownership verification', () => {
  beforeEach(() => vi.resetAllMocks());

  it('queries the exact host and accepts split TXT strings', async () => {
    resolveTxt.mockResolvedValue([['other=value'], ['did=did:plc:', 'alice']]);
    await expect(verifyDnsTxt('dev.example.com', 'did:plc:alice')).resolves.toBe('verified');
    expect(resolveTxt).toHaveBeenCalledExactlyOnceWith('_atpassport.dev.example.com.');
  });

  it.each([
    { records: [['did=did:plc:alice-other']] },
    { records: [['prefix did=did:plc:alice']] },
    { records: [['"did=did:plc:alice"']] },
    { records: [['did=did:plc:'], ['alice']] },
  ])('rejects partial or unrelated records', async ({ records }) => {
    resolveTxt.mockResolvedValue(records);
    await expect(verifyDnsTxt('example.com', 'did:plc:alice')).resolves.toBe('verification_mismatch');
  });

  it('distinguishes absent records from resolver failures and rejects invalid hosts', async () => {
    resolveTxt.mockRejectedValueOnce(Object.assign(new Error(), { code: 'ENODATA' }));
    await expect(verifyDnsTxt('example.com', 'did:plc:alice')).resolves.toBe('verification_mismatch');
    resolveTxt.mockRejectedValueOnce(Object.assign(new Error(), { code: 'ETIMEOUT' }));
    await expect(verifyDnsTxt('example.com', 'did:plc:alice')).resolves.toBe('dns_failed');
    await expect(verifyDnsTxt('https://example.com', 'did:plc:alice')).resolves.toBe('dns_failed');
    expect(resolveTxt).toHaveBeenCalledTimes(2);
  });
});
