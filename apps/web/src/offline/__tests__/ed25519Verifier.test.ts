import { describe, expect, it } from 'vitest';
import {
  decodeUnverifiedQrClaims,
  verifyOfflineQrToken,
} from '../ed25519Verifier';

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

function toBase64Url(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function spkiToPem(spki: ArrayBuffer): string {
  const b64 = arrayBufferToBase64(spki);
  const lines = b64.match(/.{1,64}/g)?.join('\n') ?? b64;
  return `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----`;
}

describe('ed25519Verifier (WebCrypto NFR-004)', () => {
  it('verifies compact <b64url>.<b64url> Ed25519 tokens and rejects tampered payloads', async () => {
    const keyPair = (await globalThis.crypto.subtle.generateKey(
      { name: 'Ed25519' },
      true,
      ['sign', 'verify'],
    )) as CryptoKeyPair;

    const spki = await globalThis.crypto.subtle.exportKey('spki', keyPair.publicKey);
    const pem = spkiToPem(spki);

    const claims = {
      v: 1 as const,
      tid: 'TKT-261209-AA1122',
      bid: 'booking-uuid-1',
      trp: 'trip-uuid-1',
      oid: 'operator-uuid-1',
      st: '1A',
      dt: '2026-12-12T06:00:00.000Z',
      iss: '2026-12-09T10:00:00.000Z',
    };

    const qrPayload = toBase64Url(
      new TextEncoder().encode(JSON.stringify(claims)),
    );
    const sig = await globalThis.crypto.subtle.sign(
      'Ed25519',
      keyPair.privateKey,
      new TextEncoder().encode(qrPayload),
    );
    const token = `${qrPayload}.${toBase64Url(sig)}`;

    const verified = await verifyOfflineQrToken(token, pem);
    expect(verified).toEqual(claims);

    // Tampered payload fails verification cleanly
    const tamperedPayload = toBase64Url(
      new TextEncoder().encode(JSON.stringify({ ...claims, st: '9Z' })),
    );
    const tamperedToken = `${tamperedPayload}.${toBase64Url(sig)}`;
    expect(await verifyOfflineQrToken(tamperedToken, pem)).toBeNull();
    expect(decodeUnverifiedQrClaims(tamperedToken)?.tid).toBe(
      'TKT-261209-AA1122',
    );
  });
});
