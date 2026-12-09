import { createHmac } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import { ChapaClientService } from '../src/modules/payments/chapa-client.service';

describe('ChapaClientService webhook HMAC verification', () => {
  const secret = 'chapa-test-webhook-secret-key';
  const configService = {
    get: jest.fn((key: string) => {
      if (key === 'CHAPA_WEBHOOK_SECRET') {
        return secret;
      }
      if (key === 'CHAPA_BASE_URL') {
        return 'https://api.chapa.co/v1';
      }
      return 'chapa-test-secret';
    }),
  } as unknown as ConfigService;

  const client = new ChapaClientService(configService);
  const rawBody = Buffer.from(
    '{"event":"charge.success","tx_ref":"BTE-TX-ABC123","status":"success"}',
    'utf8',
  );
  const validSig = createHmac('sha256', secret).update(rawBody).digest('hex');

  it('accepts valid HMAC-SHA256 signatures computed over raw payload bytes', () => {
    expect(client.verifyWebhookSignature(rawBody, validSig)).toBe(true);
    expect(client.verifyWebhookSignature(rawBody, validSig.toUpperCase())).toBe(
      true,
    );
  });

  it('rejects missing, malformed, or tampered webhook signatures', () => {
    expect(client.verifyWebhookSignature(rawBody, undefined)).toBe(false);
    expect(client.verifyWebhookSignature(rawBody, 'bad-hex')).toBe(false);
    expect(client.verifyWebhookSignature(Buffer.alloc(0), validSig)).toBe(false);

    const tamperedBody = Buffer.from(
      '{"event":"charge.success","tx_ref":"BTE-TX-HACKED","status":"success"}',
      'utf8',
    );
    expect(client.verifyWebhookSignature(tamperedBody, validSig)).toBe(false);
  });
});
