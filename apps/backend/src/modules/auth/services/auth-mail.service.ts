import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import type { LanguageCode } from '../../../database/database.types';

/**
 * Dispatches bilingual authentication emails via SMTP / MailHog without blocking DB commits (BR-069).
 */
@Injectable()
export class AuthMailService {
  private readonly logger = new Logger(AuthMailService.name);
  private readonly transporter: Transporter;
  private readonly fromAddress: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST') ?? 'localhost';
    const port = this.configService.get<number>('SMTP_PORT') ?? 1025;
    this.fromAddress =
      this.configService.get<string>('SMTP_FROM') ?? 'no-reply@busticket.local';

    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: false,
    });
  }

  /**
   * Sends a registration verification OTP email asynchronously; logs and swallows provider errors.
   */
  async sendVerificationOtp(params: {
    toEmail: string;
    fullName: string;
    code: string;
    language: LanguageCode;
  }): Promise<void> {
    const isAmharic = params.language === 'am';
    const subject = isAmharic
      ? 'BusTicket Ethiopia — የመለያ ማረጋገጫ ኮድ'
      : 'BusTicket Ethiopia — Account Verification Code';
    const text = isAmharic
      ? `ሰላም ${params.fullName}፣ የመለያ ማረጋገጫ ኮድዎ ${params.code} ነው። ኮዱ በ15 ደቂቃ ውስጥ ጊዜው ያልፋል።`
      : `Hello ${params.fullName}, your BusTicket Ethiopia verification code is ${params.code}. It expires in 15 minutes.`;

    await this.dispatchSafe(params.toEmail, subject, text);
  }

  /**
   * Sends a single-use password reset token email asynchronously; logs and swallows provider errors.
   */
  async sendPasswordResetToken(params: {
    toEmail: string;
    fullName: string;
    token: string;
    language: LanguageCode;
  }): Promise<void> {
    const isAmharic = params.language === 'am';
    const subject = isAmharic
      ? 'BusTicket Ethiopia — የይለፍ ቃል ማደሻ ቶከን'
      : 'BusTicket Ethiopia — Password Reset Instructions';
    const text = isAmharic
      ? `ሰላም ${params.fullName}፣ የይለፍ ቃልዎን ለማደስ ይህን ቶከን ይጠቀሙ፦ ${params.token}። ቶከኑ በ15 ደቂቃ ውስጥ ጊዜው ያልፋል።`
      : `Hello ${params.fullName}, use this single-use token to reset your password: ${params.token}. It expires in 15 minutes.`;

    await this.dispatchSafe(params.toEmail, subject, text);
  }

  /**
   * Sends an operator onboarding approval or rejection decision email asynchronously (SD-18, BR-069).
   */
  async sendOperatorDecisionEmail(params: {
    toEmail: string;
    legalName: string;
    decision: 'APPROVE' | 'REJECT';
    rejectionReason?: string;
  }): Promise<void> {
    const approved = params.decision === 'APPROVE';
    const subject = approved
      ? `BusTicket Ethiopia — Operator Application Approved (${params.legalName})`
      : `BusTicket Ethiopia — Operator Application Decision (${params.legalName})`;
    const text = approved
      ? `Congratulations! Your operator registration for ${params.legalName} has been approved. Your Operator Manager account is now active.`
      : `Your operator registration for ${params.legalName} was rejected. Reason: ${params.rejectionReason ?? 'Not provided.'}`;

    await this.dispatchSafe(params.toEmail, subject, text);
  }

  private async dispatchSafe(
    to: string,
    subject: string,
    text: string,
  ): Promise<void> {
    try {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to,
        subject,
        text,
      });
    } catch (error) {
      this.logger.warn(
        `SMTP dispatch failed (non-fatal per BR-069): ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }
}
