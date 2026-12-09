import type { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';

export interface SmtpMailerConfig {
  transporter: Transporter;
  fromAddress: string;
}

/**
 * Builds a reusable Nodemailer SMTP transporter from validated ConfigService settings.
 */
export function createSmtpMailer(configService: ConfigService): SmtpMailerConfig {
  const host = configService.get<string>('SMTP_HOST') ?? 'localhost';
  const port = configService.get<number>('SMTP_PORT') ?? 1025;
  const fromAddress =
    configService.get<string>('SMTP_FROM') ?? 'no-reply@busticket.local';

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: false,
  });

  return { transporter, fromAddress };
}
