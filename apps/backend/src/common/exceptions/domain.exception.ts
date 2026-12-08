import { HttpException, type HttpStatus } from '@nestjs/common';

export interface ErrorDetail {
  field?: string;
  reason: string;
}

export interface DomainExceptionPayload {
  code: string;
  message: string;
  details?: ErrorDetail[];
}

/**
 * Structured HTTP exception carrying canonical domain error codes aligned with OpenAPI ErrorResponse.
 */
export class DomainException extends HttpException {
  constructor(
    statusCode: HttpStatus,
    code: string,
    message: string,
    details?: ErrorDetail[],
  ) {
    const payload: DomainExceptionPayload = details
      ? { code, message, details }
      : { code, message };
    super(payload, statusCode);
  }
}
