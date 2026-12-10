import { verifyMessage } from 'ethers';

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;

export function isValidAddress(address: string): boolean {
  return ADDRESS_RE.test(address);
}

/** Recover the signer and compare to the claimed address; never throws. */
export function verifyWalletSignature(
  message: string,
  signature: string,
  address: string,
): boolean {
  try {
    return verifyMessage(message, signature).toLowerCase() === address.toLowerCase();
  } catch {
    return false;
  }
}

export interface LinkRequestState {
  used_at: string | null;
  expires_at: string;
}

/**
 * Null when the link request may be consumed; otherwise the HTTP error to
 * return. `now` is injectable for tests.
 */
export function linkRequestError(
  request: LinkRequestState | null,
  now: number = Date.now(),
): { status: number; error: string } | null {
  if (!request) return { status: 400, error: 'Unknown link request' };
  if (request.used_at) return { status: 409, error: 'This link request was already used' };
  if (new Date(request.expires_at).getTime() < now) {
    return { status: 410, error: 'This link request expired — try again' };
  }
  return null;
}