import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DomainException } from '../../common/exceptions/domain.exception';

export interface ChapaInitializeParams {
  txRef: string;
  amountEtb: number;
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber: string | null;
  returnUrl: string;
  callbackUrl: string;
}

export interface ChapaVerifiedTransaction {
  status: 'success' | 'failed' | 'pending';
  txRef: string;
  gatewayReference: string | null;
  amountEtb: number | null;
  currency: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Wraps Chapa Sandbox HTTP API initialization, S2S transaction verification, and constant-time HMAC signature checks.
 */
@Injectable()
export class ChapaClientService {
  private readonly baseUrl: string;
  private readonly secretKey: string;
  private readonly webhookSecret: string;

  constructor(configService: ConfigService) {
    this.baseUrl = (
      configService.get<string>('CHAPA_BASE_URL') ?? 'https://api.chapa.co/v1'
    ).replace(/\/+$/, '');
    this.secretKey = configService.get<string>('CHAPA_SECRET_KEY') ?? '';
    this.webhookSecret =
      configService.get<string>('CHAPA_WEBHOOK_SECRET') ?? '';
  }

  /**
   * Verifies `x-chapa-signature` HMAC-SHA256 signature computed over raw request body bytes (`BR-043`).
   */
  verifyWebhookSignature(
    rawBody: Buffer | undefined,
    signatureHeader: string | string[] | undefined,
  ): boolean {
    if (!rawBody || rawBody.length === 0 || this.webhookSecret.length === 0) {
      return false;
    }

    const rawHeader = Array.isArray(signatureHeader)
      ? signatureHeader[0]
      : signatureHeader;
    if (typeof rawHeader !== 'string') {
      return false;
    }

    const providedHex = rawHeader.trim().toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(providedHex)) {
      return false;
    }

    const expectedHex = createHmac('sha256', this.webhookSecret)
      .update(rawBody)
      .digest('hex')
      .toLowerCase();

    return timingSafeEqual(
      Buffer.from(providedHex, 'utf8'),
      Buffer.from(expectedHex, 'utf8'),
    );
  }

  /**
   * Initializes a hosted Chapa Sandbox checkout session without handling card/wallet credentials (`FR-054`, `NFR-006`).
   */
  async initializeTransaction(
    params: ChapaInitializeParams,
  ): Promise<{ checkoutUrl: string }> {
    if (this.secretKey.length === 0) {
      throw new DomainException(
        HttpStatus.BAD_GATEWAY,
        'PAYMENT_GATEWAY_UNAVAILABLE',
        'Chapa gateway credentials are not configured.',
      );
    }

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}/transaction/initialize`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: params.amountEtb.toFixed(2),
          currency: 'ETB',
          email: params.email,
          first_name: params.firstName,
          last_name: params.lastName,
          ...(params.phoneNumber ? { phone_number: params.phoneNumber } : {}),
          tx_ref: params.txRef,
          callback_url: params.callbackUrl,
          return_url: params.returnUrl,
        }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new DomainException(
        HttpStatus.BAD_GATEWAY,
        'PAYMENT_GATEWAY_UNAVAILABLE',
        'Unable to reach Chapa payment gateway.',
      );
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!response.ok || !isRecord(payload)) {
      throw new DomainException(
        HttpStatus.BAD_GATEWAY,
        'PAYMENT_GATEWAY_UNAVAILABLE',
        'Chapa payment gateway rejected transaction initialization.',
      );
    }

    const data = isRecord(payload.data) ? payload.data : null;
    const checkoutUrl =
      data && typeof data.checkout_url === 'string' ? data.checkout_url : '';
    if (payload.status !== 'success' || checkoutUrl.length === 0) {
      throw new DomainException(
        HttpStatus.BAD_GATEWAY,
        'PAYMENT_GATEWAY_UNAVAILABLE',
        'Chapa gateway returned an invalid checkout URL.',
      );
    }

    return { checkoutUrl };
  }

  /**
   * Executes authoritative server-to-server Chapa transaction verification (`FR-058`, `BR-042`).
   */
  async verifyTransaction(txRef: string): Promise<ChapaVerifiedTransaction> {
    if (this.secretKey.length === 0) {
      throw new DomainException(
        HttpStatus.BAD_GATEWAY,
        'PAYMENT_GATEWAY_UNAVAILABLE',
        'Chapa gateway credentials are not configured.',
      );
    }

    let response: Response;
    try {
      response = await fetch(
        `${this.baseUrl}/transaction/verify/${encodeURIComponent(txRef)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
          },
          signal: AbortSignal.timeout(10_000),
        },
      );
    } catch {
      throw new DomainException(
        HttpStatus.BAD_GATEWAY,
        'PAYMENT_GATEWAY_UNAVAILABLE',
        'Unable to verify transaction with Chapa payment gateway.',
      );
    }

    const payload = (await response.json().catch(() => null)) as unknown;
    if (!response.ok || !isRecord(payload)) {
      throw new DomainException(
        HttpStatus.BAD_GATEWAY,
        'PAYMENT_GATEWAY_UNAVAILABLE',
        'Chapa transaction verification request failed.',
      );
    }

    const data = isRecord(payload.data) ? payload.data : null;
    const rawGatewayStatus =
      (data && typeof data.status === 'string'
        ? data.status
        : typeof payload.status === 'string'
          ? payload.status
          : 'pending'
      )
        .trim()
        .toLowerCase();

    let status: ChapaVerifiedTransaction['status'] = 'pending';
    if (rawGatewayStatus === 'success') {
      status = 'success';
    } else if (
      rawGatewayStatus === 'failed' ||
      rawGatewayStatus === 'cancelled' ||
      rawGatewayStatus === 'expired'
    ) {
      status = 'failed';
    }

    const parsedAmount =
      data && (typeof data.amount === 'number' || typeof data.amount === 'string')
        ? Number(data.amount)
        : Number.NaN;

    return {
      status,
      txRef:
        data && typeof data.tx_ref === 'string' && data.tx_ref.trim().length > 0
          ? data.tx_ref.trim()
          : txRef,
      gatewayReference:
        data && typeof data.reference === 'string' && data.reference.length > 0
          ? data.reference
          : null,
      amountEtb: Number.isFinite(parsedAmount) ? parsedAmount : null,
      currency:
        data && typeof data.currency === 'string'
          ? data.currency.trim().toUpperCase()
          : null,
    };
  }
}
