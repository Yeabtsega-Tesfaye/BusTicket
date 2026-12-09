import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Dispatches mobile push notifications via Firebase Cloud Messaging HTTP v1 API (`FR-088`).
 */
@Injectable()
export class FcmSenderService {
  constructor(private readonly configService: ConfigService) {}

  async sendPush(params: {
    token: string | null;
    title: string;
    body: string;
    data?: Record<string, string>;
  }): Promise<void> {
    if (!params.token || params.token.trim().length === 0) {
      throw new Error('Passenger has no registered FCM device token.');
    }

    const projectId = this.configService.get<string>('FCM_PROJECT_ID') ?? '';
    const accessToken =
      this.configService.get<string>('FCM_ACCESS_TOKEN') ?? '';

    if (projectId.length === 0 || accessToken.length === 0) {
      throw new Error('FCM provider credentials are not configured.');
    }

    const url = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/messages:send`;
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: params.token.trim(),
          notification: {
            title: params.title,
            body: params.body,
          },
          ...(params.data ? { data: params.data } : {}),
        },
      }),
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      throw new Error(
        `FCM request failed with status ${response.status}: ${errorText.slice(0, 200)}`,
      );
    }
  }
}
