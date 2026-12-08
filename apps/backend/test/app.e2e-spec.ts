import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { ErrorResponseBody } from '../src/common/filters/http-exception.filter';
import { DatabaseService } from '../src/database/database.service';
import type { HealthCheckResponse } from '../src/health/health.controller';

describe('Backend Bootstrap & Swagger Smoke (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DatabaseService)
      .useValue({
        ping: jest.fn().mockResolvedValue({ ok: true, latencyMs: 1 }),
        onModuleDestroy: jest.fn().mockResolvedValue(undefined),
      })
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns readiness payload with X-Request-Id header', async () => {
    const server = app.getHttpServer() as App;
    const response = await request(server).get('/api/v1/health').expect(200);
    const body = response.body as HealthCheckResponse;

    expect(body.status).toBe('ok');
    expect(body.database.status).toBe('up');
    expect(typeof response.headers['x-request-id']).toBe('string');
  });

  it('GET /api/v1/docs serves Swagger UI HTML and OpenAPI JSON', async () => {
    const server = app.getHttpServer() as App;
    await request(server).get('/api/v1/docs').expect(200);
    const jsonRes = await request(server)
      .get('/api/v1/docs-json')
      .expect(200);
    const spec = jsonRes.body as { info?: { title?: string } };
    expect(spec.info?.title).toBe('BusTicket Ethiopia REST API');
  });

  it('returns canonical ErrorResponse JSON for unknown routes', async () => {
    const server = app.getHttpServer() as App;
    const response = await request(server)
      .get('/api/v1/does-not-exist')
      .expect(404);
    const body = response.body as ErrorResponseBody;

    expect(body.success).toBe(false);
    expect(body.error.statusCode).toBe(404);
    expect(body.error.code).toBe('NOT_FOUND');
    expect(body.meta.path).toBe('/api/v1/does-not-exist');
    expect(body.meta.requestId).toMatch(/^[0-9a-f-]{36}$/i);
  });
});
