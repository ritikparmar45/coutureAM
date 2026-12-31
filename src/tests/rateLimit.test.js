import express from 'express';
import request from 'supertest';
import { createLimiter } from '../middleware/rateLimit.middleware.js';

describe('Rate Limiting Middleware', () => {
  test('returns HTTP 429 with structured JSON body when request limit is exceeded', async () => {
    const testApp = express();
    testApp.use(
      createLimiter({
        windowMs: 60_000,
        max: 2,
        message: 'Custom rate limit exceeded',
        skipInTest: false,
      })
    );
    testApp.post('/limited', (_req, res) => res.status(201).json({ ok: true }));

    const first = await request(testApp).post('/limited');
    const second = await request(testApp).post('/limited');
    const third = await request(testApp).post('/limited');

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(third.status).toBe(429);
    expect(third.body.success).toBe(false);
    expect(third.body.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(third.body.message).toBe('Custom rate limit exceeded');
  });
});
