import {
  BadRequestException,
  HttpStatus,
  NotFoundException,
  type ArgumentsHost,
} from '@nestjs/common';
import { DomainException } from '../src/common/exceptions/domain.exception';
import {
  HttpExceptionFilter,
  type ErrorResponseBody,
} from '../src/common/filters/http-exception.filter';

interface MockResponse {
  statusCode?: number;
  body?: ErrorResponseBody;
  status: jest.Mock<MockResponse, [number]>;
  json: jest.Mock<MockResponse, [ErrorResponseBody]>;
}

function createMockHost(
  path = '/api/v1/trips/uuid/holds',
  requestId = 'c39f2c71-48d8-4a94-9e70-6a98e1b0a123',
): { host: ArgumentsHost; response: MockResponse } {
  const response: MockResponse = {
    status: jest.fn<MockResponse, [number]>(),
    json: jest.fn<MockResponse, [ErrorResponseBody]>(),
  };
  response.status.mockImplementation((code: number) => {
    response.statusCode = code;
    return response;
  });
  response.json.mockImplementation((payload: ErrorResponseBody) => {
    response.body = payload;
    return response;
  });

  const request = {
    method: 'POST',
    originalUrl: path,
    url: path,
    requestId,
  };

  const host = {
    switchToHttp: () => ({
      getRequest: () => request,
      getResponse: () => response,
    }),
  } as unknown as ArgumentsHost;

  return { host, response };
}

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  it('formats DomainException into the canonical OpenAPI ErrorResponse envelope', () => {
    const { host, response } = createMockHost();
    const exception = new DomainException(
      HttpStatus.CONFLICT,
      'SEATS_UNAVAILABLE',
      'One or more selected seats are no longer available.',
      [{ field: 'seatLabels', reason: 'Seat 2A is currently HELD.' }],
    );

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(409);
    expect(response.body).toEqual({
      success: false,
      error: {
        statusCode: 409,
        code: 'SEATS_UNAVAILABLE',
        message: 'One or more selected seats are no longer available.',
        details: [{ field: 'seatLabels', reason: 'Seat 2A is currently HELD.' }],
      },
      meta: {
        timestampUtc: expect.any(String) as string,
        path: '/api/v1/trips/uuid/holds',
        requestId: 'c39f2c71-48d8-4a94-9e70-6a98e1b0a123',
      },
    });
  });

  it('maps ValidationPipe BadRequestException arrays to VALIDATION_ERROR details', () => {
    const { host, response } = createMockHost('/api/v1/auth/register');
    const exception = new BadRequestException([
      'email must be an email',
      'password must be longer than or equal to 8 characters',
    ]);

    filter.catch(exception, host);

    expect(response.status).toHaveBeenCalledWith(400);
    expect(response.body?.error).toEqual({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Input validation failed.',
      details: [
        { reason: 'email must be an email' },
        { reason: 'password must be longer than or equal to 8 characters' },
      ],
    });
  });

  it('maps standard NestJS HttpException statuses to canonical default codes', () => {
    const { host, response } = createMockHost('/api/v1/missing');
    filter.catch(new NotFoundException('Route not found'), host);

    expect(response.status).toHaveBeenCalledWith(404);
    expect(response.body?.error).toEqual({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Route not found',
    });
  });

  it('sanitizes unexpected non-HTTP errors to 500 INTERNAL_SERVER_ERROR', () => {
    const { host, response } = createMockHost('/api/v1/health');
    filter.catch(new Error('sensitive postgres connection string'), host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.body?.error).toEqual({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred.',
    });
  });

  it('localizes error messages when Accept-Language header requests Amharic', () => {
    const response: MockResponse = {
      status: jest.fn<MockResponse, [number]>(),
      json: jest.fn<MockResponse, [ErrorResponseBody]>(),
    };
    response.status.mockImplementation((code: number) => {
      response.statusCode = code;
      return response;
    });
    response.json.mockImplementation((payload: ErrorResponseBody) => {
      response.body = payload;
      return response;
    });

    const amRequest = {
      method: 'POST',
      originalUrl: '/api/v1/auth/login',
      url: '/api/v1/auth/login',
      requestId: 'c39f2c71-48d8-4a94-9e70-6a98e1b0a123',
      headers: { 'accept-language': 'am' },
    };
    const host = {
      switchToHttp: () => ({
        getRequest: () => amRequest,
        getResponse: () => response,
      }),
    } as unknown as ArgumentsHost;

    filter.catch(
      new DomainException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Invalid login credentials.',
      ),
      host,
    );

    expect(response.body?.error.message).toBe(
      'መለያ ወይም የይለፍ ቃል ትክክል አይደለም።',
    );
  });
});
