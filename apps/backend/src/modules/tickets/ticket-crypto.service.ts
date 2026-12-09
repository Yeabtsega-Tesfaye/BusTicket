import {
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
  verify,
  type KeyObject,
} from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export interface TicketQrClaims {
  v: 1;
  tid: string;
  bid: string;
  trp: string;
  oid: string;
  st: string;
  dt: string;
  iss: string;
}

export interface SignedTicketToken {
  qrPayload: string;
  qrSignature: string;
  signedQrPayload: string;
}

function normalizePem(raw: string | undefined): string {
  return raw ? raw.replace(/\\n/g, '\n').trim() : '';
}

function isTicketQrClaims(value: unknown): value is TicketQrClaims {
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
 * Signs and verifies compact Ed25519 QR e-ticket payloads (`FR-066`, `NFR-004`).
 * Private key never leaves the backend; public SPKI PEM is exposed safely for verification clients.
 */
@Injectable()
export class TicketCryptoService {
  private readonly logger = new Logger(TicketCryptoService.name);
  private readonly privateKey: KeyObject;
  private readonly publicKey: KeyObject;
  private readonly publicKeyPem: string;

  constructor(configService: ConfigService) {
    const privatePem = normalizePem(
      configService.get<string>('ED25519_PRIVATE_KEY_PEM'),
    );
    const publicPem = normalizePem(
      configService.get<string>('ED25519_PUBLIC_KEY_PEM'),
    );

    if (privatePem.length > 0 && publicPem.length > 0) {
      this.privateKey = createPrivateKey({ key: privatePem, format: 'pem' });
      this.publicKey = createPublicKey({ key: publicPem, format: 'pem' });
      if (
        this.privateKey.asymmetricKeyType !== 'ed25519' ||
        this.publicKey.asymmetricKeyType !== 'ed25519'
      ) {
        throw new Error('Configured ticket signing keys must be Ed25519.');
      }
      this.publicKeyPem = this.publicKey
        .export({ type: 'spki', format: 'pem' })
        .toString();

      // Probe sign + verify to ensure configured private & public PEMs form a valid pair.
      const probe = Buffer.from('busticket-ed25519-probe', 'utf8');
      const sig = sign(null, probe, this.privateKey);
      if (!verify(null, probe, this.publicKey, sig)) {
        throw new Error(
          'Configured ED25519_PRIVATE_KEY_PEM and ED25519_PUBLIC_KEY_PEM do not match.',
        );
      }
    } else {
      const nodeEnv = configService.get<string>('NODE_ENV') ?? 'development';
      if (nodeEnv === 'production') {
        throw new Error(
          'ED25519_PRIVATE_KEY_PEM and ED25519_PUBLIC_KEY_PEM must be set in production.',
        );
      }
      const pair = generateKeyPairSync('ed25519');
      this.privateKey = pair.privateKey;
      this.publicKey = pair.publicKey;
      this.publicKeyPem = this.publicKey
        .export({ type: 'spki', format: 'pem' })
        .toString();
      this.logger.warn(
        'Generated ephemeral Ed25519 keypair for non-production QR ticket signing.',
      );
    }
  }

  getPublicKeyPem(): string {
    return this.publicKeyPem;
  }

  signClaims(claims: TicketQrClaims): SignedTicketToken {
    const qrPayload = Buffer.from(JSON.stringify(claims), 'utf8').toString(
      'base64url',
    );
    const signatureBuf = sign(
      null,
      Buffer.from(qrPayload, 'utf8'),
      this.privateKey,
    );
    const qrSignature = signatureBuf.toString('base64url');
    return {
      qrPayload,
      qrSignature,
      signedQrPayload: `${qrPayload}.${qrSignature}`,
    };
  }

  /**
   * Cryptographically verifies an Ed25519-signed compact QR payload (`<b64url>.<b64url>`)
   * using ONLY the public key (`NFR-004`). Returns parsed claims or `null` if tampered/malformed.
   */
  verifySignedQrToken(signedQrPayload: string): TicketQrClaims | null {
    const parts = signedQrPayload.trim().split('.');
    if (parts.length !== 2) {
      return null;
    }
    const [qrPayload, qrSignature] = parts;
    if (!qrPayload || !qrSignature) {
      return null;
    }

    try {
      const sigBuf = Buffer.from(qrSignature, 'base64url');
      const isValid = verify(
        null,
        Buffer.from(qrPayload, 'utf8'),
        this.publicKey,
        sigBuf,
      );
      if (!isValid) {
        return null;
      }

      const decoded = JSON.parse(
        Buffer.from(qrPayload, 'base64url').toString('utf8'),
      ) as unknown;
      return isTicketQrClaims(decoded) ? decoded : null;
    } catch {
      return null;
    }
  }
}
