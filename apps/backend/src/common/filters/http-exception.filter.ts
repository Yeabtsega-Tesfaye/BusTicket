import { randomUUID } from 'node:crypto';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ErrorDetail } from '../exceptions/domain.exception';
import {
  localizeErrorMessage,
  resolveAcceptLanguage,
} from '../i18n/error-messages';
import type { RequestWithId } from '../middleware/request-id.middleware';

export interface ErrorResponseBody {
  success: false;
  error: {
    statusCode: number;
    code: string;
    message: string;
    details?: ErrorDetail[];
  };
  meta: {
    timestampUtc: string;
    path: string;
    requestId: string;
  };
}

const DEFAULT_ERROR_CODES: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.GONE]: 'GONE',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMIT_EXCEEDED',
  [HttpStatus.BAD_GATEWAY]: 'PAYMENT_GATEWAY_UNAVAILABLE',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
  [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
};

interface ExtractedError {
  statusCode: number;
  code: string;
  message: string;
  details?: ErrorDetail[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function parseDetails(rawDetails: unknown): ErrorDetail[] | undefined {
  if (!Array.isArray(rawDetails)) {
    return undefined;
  }
  const normalized: ErrorDetail[] = [];
  for (const item of rawDetails) {
    if (isRecord(item) && typeof item.reason === 'string') {
      normalized.push({
        ...(typeof item.field === 'string' ? { field: item.field } : {}),
        reason: item.reason,
      });
    }
  }
  return normalized.length > 0 ? normalized : undefined;
}

/**
 * Global NestJS exception filter enforcing the OpenAPI ErrorResponse JSON envelope.
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<RequestWithId>();
    const response = ctx.getResponse<Response>();

    const extracted = this.extractError(exception);
    const requestId = request.requestId ?? randomUUID();
    const path = request.originalUrl || request.url;
    const rawAcceptLanguage =
      typeof request.header === 'function'
        ? request.header('accept-language')
        : request.headers?.['accept-language'];
    const language = resolveAcceptLanguage(rawAcceptLanguage);
    const localizedMessage = localizeErrorMessage(
      extracted.code,
      extracted.message,
      language,
    );

    if (extracted.statusCode >= 500) {
      this.logger.error(
        `[${requestId}] ${request.method} ${path} -> ${extracted.statusCode} ${extracted.code}`,
        exception instanceof Error ? exception.stack : String(exception),
      );
    }

    const body: ErrorResponseBody = {
      success: false,
      error: {
        statusCode: extracted.statusCode,
        code: extracted.code,
        message: localizedMessage,
        ...(extracted.details ? { details: extracted.details } : {}),
      },
      meta: {
        timestampUtc: new Date().toISOString(),
        path,
        requestId,
      },
    };

    response.status(extracted.statusCode).json(body);
  }

  private extractError(exception: unknown): ExtractedError {
    if (!(exception instanceof HttpException)) {
      return {
        statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected internal error occurred.',
      };
    }

    const statusCode = exception.getStatus();
    const rawResponse = exception.getResponse();
    const fallbackCode =
      DEFAULT_ERROR_CODES[statusCode] ?? 'INTERNAL_SERVER_ERROR';

    if (typeof rawResponse === 'string') {
      return { statusCode, code: fallbackCode, message: rawResponse };
    }

    if (!isRecord(rawResponse)) {
      return { statusCode, code: fallbackCode, message: exception.message };
    }

    const explicitCode =
      typeof rawResponse.code === 'string' ? rawResponse.code : undefined;
    const rawMessage = rawResponse.message;
    const explicitDetails = parseDetails(rawResponse.details);

    if (Array.isArray(rawMessage)) {
      const details: ErrorDetail[] = rawMessage
        .filter((msg): msg is string => typeof msg === 'string')
        .map((reason) => ({ reason }));
      return {
        statusCode,
        code: explicitCode ?? 'VALIDATION_ERROR',
        message: 'Input validation failed.',
        details: details.length > 0 ? details : explicitDetails,
      };
    }

    const message =
      typeof rawMessage === 'string' && rawMessage.length > 0
        ? rawMessage
        : exception.message;

    return {
      statusCode,
      code: explicitCode ?? fallbackCode,
      message,
      ...(explicitDetails ? { details: explicitDetails } : {}),
    };
  }
}
