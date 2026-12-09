export interface VerifiedQrClaims {
  v: 1;
  tid: string;
  bid: string;
  trp: string;
  oid: string;
  st: string;
  dt: string;
  iss: string;
}

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function spkiPemToDerBytes(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  return base64UrlToUint8Array(body);
}

function isVerifiedQrClaims(value: unknown): value is VerifiedQrClaims {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const obj = value as Record<string, unknown>;
  return (
    obj.v === 1 &&
    typeof obj.tid === 'string' &&
    typeof obj.bid === 'string' &&
    typeof obj.trp === 'string' &&
    typeof obj.oid === 'string' &&
    typeof obj.st === 'string' &&
    typeof obj.dt === 'string' &&
    typeof obj.iss === 'string'
  );
}

/**
 * Extracts claims unverified (only for logging rejected `ticketId` telemetry when signature verification fails).
 */
export function decodeUnverifiedQrClaims(rawInput: string): VerifiedQrClaims | null {
  const parts = rawInput.trim().split('.');
  if (parts.length !== 2 || !parts[0]) {
    return null;
  }
  try {
    const jsonBytes = base64UrlToUint8Array(parts[0]);
    const parsed = JSON.parse(new TextDecoder().decode(jsonBytes)) as unknown;
    return isVerifiedQrClaims(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Verifies a compact `<b64url>.<b64url>` Ed25519 QR payload natively via WebCrypto SPKI public key (`NFR-004`).
 * Mirrors backend `TicketCryptoService.signClaims` byte-for-byte by verifying UTF-8 bytes of `qrPayload`.
 */
export async function verifyOfflineQrToken(
  signedQrPayload: string,
  publicKeyPem: string,
): Promise<VerifiedQrClaims | null> {
  const parts = signedQrPayload.trim().split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [qrPayload, qrSignature] = parts;
  if (!qrPayload || !qrSignature || !globalThis.crypto?.subtle) {
    return null;
  }

  try {
    const key = await globalThis.crypto.subtle.importKey(
      'spki',
      spkiPemToDerBytes(publicKeyPem),
      { name: 'Ed25519' },
      false,
      ['verify'],
    );
    const sigBytes = base64UrlToUint8Array(qrSignature);
    const signedBytes = new TextEncoder().encode(qrPayload);
    const isValid = await globalThis.crypto.subtle.verify(
      'Ed25519',
      key,
      sigBytes,
      signedBytes,
    );
    if (!isValid) {
      return null;
    }

    const decoded = JSON.parse(
      new TextDecoder().decode(base64UrlToUint8Array(qrPayload)),
    ) as unknown;
    return isVerifiedQrClaims(decoded) ? decoded : null;
  } catch {
    return null;
  }
}
