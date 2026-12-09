import { generateKeyPairSync, verify } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import {
  TicketCryptoService,
  type TicketQrClaims,
} from '../src/modules/tickets/ticket-crypto.service';

function makeConfig(overrides: Record<string, string> = {}): ConfigService {
  const values: Record<string, string> = {
    NODE_ENV: 'test',
    ED25519_PRIVATE_KEY_PEM: '',
    ED25519_PUBLIC_KEY_PEM: '',
    ...overrides,
  };
  return {
    get: jest.fn((key: string) => values[key]),
  } as unknown as ConfigService;
}

describe('TicketCryptoService (Ed25519 QR signing)', () => {
  const sampleClaims: TicketQrClaims = {
    v: 1,
    tid: 'TKT-261209-A1B2C3',
    bid: 'booking-uuid-1',
    trp: 'trip-uuid-1',
    oid: 'operator-uuid-1',
    st: '2A',
    dt: '2026-08-15T06:00:00.000Z',
    iss: '2026-08-01T12:00:00.000Z',
  };

  it('signs and verifies QR ticket tokens using configured Ed25519 keys without exposing private key in public PEM', () => {
    const { privateKey, publicKey } = generateKeyPairSync('ed25519');
    const privPem = privateKey
      .export({ type: 'pkcs8', format: 'pem' })
      .toString();
    const pubPem = publicKey
      .export({ type: 'spki', format: 'pem' })
      .toString();

    const service = new TicketCryptoService(
      makeConfig({
        ED25519_PRIVATE_KEY_PEM: privPem.replace(/\n/g, '\\n'),
        ED25519_PUBLIC_KEY_PEM: pubPem.replace(/\n/g, '\\n'),
      }),
    );

    const signed = service.signClaims(sampleClaims);
    expect(signed.signedQrPayload).toBe(
      `${signed.qrPayload}.${signed.qrSignature}`,
    );

    // Independent verification with public SPKI key only (as done by web/offline verifiers)
    const independentVerified = verify(
      null,
      Buffer.from(signed.qrPayload, 'utf8'),
      service.getPublicKeyPem(),
      Buffer.from(signed.qrSignature, 'base64url'),
    );
    expect(independentVerified).toBe(true);

    expect(service.verifySignedQrToken(signed.signedQrPayload)).toEqual(
      sampleClaims,
    );

    // Tampered payload rejected
    const forgedPayload = Buffer.from(
      JSON.stringify({ ...sampleClaims, st: '1A' }),
      'utf8',
    ).toString('base64url');
    expect(
      service.verifySignedQrToken(`${forgedPayload}.${signed.qrSignature}`),
    ).toBeNull();

    // Tampered signature rejected
    expect(
      service.verifySignedQrToken(
        `${signed.qrPayload}.${signed.qrSignature.slice(0, -4)}AAAA`,
      ),
    ).toBeNull();
  });

  it('rejects mismatched private/public Ed25519 PEM pairs and requires keys in production', () => {
    const pair1 = generateKeyPairSync('ed25519');
    const pair2 = generateKeyPairSync('ed25519');

    expect(
      () =>
        new TicketCryptoService(
          makeConfig({
            ED25519_PRIVATE_KEY_PEM: pair1.privateKey
              .export({ type: 'pkcs8', format: 'pem' })
              .toString(),
            ED25519_PUBLIC_KEY_PEM: pair2.publicKey
              .export({ type: 'spki', format: 'pem' })
              .toString(),
          }),
        ),
    ).toThrow(/do not match/i);

    expect(
      () => new TicketCryptoService(makeConfig({ NODE_ENV: 'production' })),
    ).toThrow(/production/i);
  });
});
