import { describe, expect, it } from 'vitest';
import { Wallet } from 'ethers';
import {
  isValidAddress,
  linkRequestError,
  verifyWalletSignature,
} from '../../../../../backend/ai-server/src/services/walletClaimUtils';

const ADDRESS = `0x${'a'.repeat(40)}`;

describe('isValidAddress', () => {
  it('accepts 0x + 40 hex chars', () => {
    expect(isValidAddress(ADDRESS)).toBe(true);
  });

  it('rejects malformed addresses', () => {
    expect(isValidAddress('0x123')).toBe(false);
    expect(isValidAddress('not-an-address')).toBe(false);
  });
});

describe('verifyWalletSignature', () => {
  const message = 'Chamfer AI wants to link wallet';

  it('accepts a signature from the claimed wallet', async () => {
    const wallet = Wallet.createRandom();
    const signature = await wallet.signMessage(message);
    expect(verifyWalletSignature(message, signature, wallet.address)).toBe(true);
  });

  it('rejects a signature from a different wallet', async () => {
    const signer = Wallet.createRandom();
    const other = Wallet.createRandom();
    const signature = await signer.signMessage(message);
    expect(verifyWalletSignature(message, signature, other.address)).toBe(false);
  });

  it('rejects a different message', async () => {
    const wallet = Wallet.createRandom();
    const signature = await wallet.signMessage(message);
    expect(verifyWalletSignature(`${message} tampered`, signature, wallet.address)).toBe(false);
  });

  it('rejects a malformed signature without throwing', () => {
    expect(verifyWalletSignature(message, '0xdeadbeef', ADDRESS)).toBe(false);
  });
});

describe('linkRequestError', () => {
  const now = Date.now();
  const future = new Date(now + 60_000).toISOString();
  const past = new Date(now - 60_000).toISOString();

  it('rejects an unknown request (400)', () => {
    expect(linkRequestError(null, now)?.status).toBe(400);
  });

  it('rejects a used request (409)', () => {
    expect(linkRequestError({ used_at: future, expires_at: future }, now)?.status).toBe(409);
  });

  it('rejects an expired request (410)', () => {
    expect(linkRequestError({ used_at: null, expires_at: past }, now)?.status).toBe(410);
  });

  it('accepts a fresh request', () => {
    expect(linkRequestError({ used_at: null, expires_at: future }, now)).toBeNull();
  });
});