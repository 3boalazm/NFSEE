import { Test } from '@nestjs/testing';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module.js';

// Requires the dev database (see README). Full acceptance flows: test/smoke.mjs
describe('API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health', () => request(app.getHttpServer()).get('/health').expect(200));
  it('protects private routes', () => request(app.getHttpServer()).get('/me').expect(401));
});
