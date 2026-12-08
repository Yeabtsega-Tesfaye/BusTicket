import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const UUID_V4_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface RequestWithId extends Request {
  requestId?: string;
}

/**
 * Attaches a validated or freshly generated UUID request identifier to each HTTP request.
 */
export function requestIdMiddleware(
  req: RequestWithId,
  res: Response,
  next: NextFunction,
): void {
  const headerValue = req.header('x-request-id');
  const requestId =
    headerValue && UUID_V4_PATTERN.test(headerValue)
      ? headerValue
      : randomUUID();
  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  next();
}
