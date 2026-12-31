import crypto from 'crypto';
import request from 'supertest';
import app from '../app.js';
import { config } from '../config/env.js';
import { Order } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { WebhookEvent } from '../models/WebhookEvent.js';
import { User } from '../models/User.js';
import { processWebhookEvent } from '../services/webhook.service.js';
import { webhookQueue } from '../services/webhookQueue.service.js';
import { setupTestDatabase, clearTestDatabase, teardownTestDatabase } from './setup.js';

beforeAll(async () => {
  await setupTestDatabase();
});

afterEach(async () => {
  await clearTestDatabase();
});

afterAll(async () => {
  await teardownTestDatabase();
});

const signPayload = (rawBodyString, secret = config.shopify.webhookSecret) =>
  crypto.createHmac('sha256', secret).update(rawBodyString, 'utf8').digest('base64');

const orderWebhookPayload = {
  id: 987654321,
  email: 'shopify.buyer@couture.test',
  financial_status: 'paid',
  customer: {
    first_name: 'Neha',
    last_name: 'Sharma',
    email: 'shopify.buyer@couture.test',
    phone: '+91-9988776655',
  },
  line_items: [
    {
      product_id: 112233,
      title: 'Handloom Silk Dupatta',
      quantity: 2,
      price: '89.50',
    },
  ],
};

const productWebhookPayload = {
  id: 55667788,
  title: 'Ivory Bridal Lehenga',
  vendor: 'Code To Couture',
  status: 'active',
  updated_at: '2026-12-31T08:00:00Z',
  variants: [
    {
      price: '1299.00',
      inventory_quantity: 5,
    },
  ],
};

const waitForEventStatus = async (eventId, expectedStatus, timeoutMs = 4000) => {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const event = await WebhookEvent.findOne({ eventId });
    if (event && event.status === expectedStatus) {
      return event;
    }
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  return WebhookEvent.findOne({ eventId });
};

describe('Shopify Webhook System', () => {
  test('accepts valid HMAC webhook, persists event, and processes orders/create asynchronously', async () => {
    const rawBody = JSON.stringify(orderWebhookPayload);
    const hmac = signPayload(rawBody);
    const eventId = 'wh-evt-valid-order-1';

    const res = await request(app)
      .post('/api/v1/webhooks/shopify')
      .set('Content-Type', 'application/json')
      .set('X-Shopify-Topic', 'orders/create')
      .set('X-Shopify-Webhook-Id', eventId)
      .set('X-Shopify-Shop-Domain', 'code-to-couture.myshopify.com')
      .set('X-Shopify-Hmac-SHA256', hmac)
      .send(rawBody);

    expect(res.status).toBe(202);
    expect(res.body.data.duplicate).toBe(false);

    const processedEvent = await waitForEventStatus(eventId, 'completed');
    expect(processedEvent).not.toBeNull();
    expect(processedEvent.status).toBe('completed');
    expect(processedEvent.hmacVerified).toBe(true);
    expect(processedEvent.attempts).toBe(1);
    expect(processedEvent.processingDurationMs).toBeGreaterThanOrEqual(0);

    const order = await Order.findOne({ externalOrderId: String(orderWebhookPayload.id) });
    expect(order).not.toBeNull();
    expect(order.totalAmount).toBe(179);
    expect(order.source).toBe('shopify_webhook');
  });

  test('processes products/update webhook and upserts product projection', async () => {
    const rawBody = JSON.stringify(productWebhookPayload);
    const hmac = signPayload(rawBody);
    const eventId = 'wh-evt-product-1';

    const res = await request(app)
      .post('/api/v1/webhooks/shopify')
      .set('Content-Type', 'application/json')
      .set('X-Shopify-Topic', 'products/update')
      .set('X-Shopify-Webhook-Id', eventId)
      .set('X-Shopify-Hmac-SHA256', hmac)
      .send(rawBody);

    expect(res.status).toBe(202);

    const processedEvent = await waitForEventStatus(eventId, 'completed');
    expect(processedEvent.status).toBe('completed');

    const product = await Product.findOne({ shopifyProductId: String(productWebhookPayload.id) });
    expect(product).not.toBeNull();
    expect(product.title).toBe('Ivory Bridal Lehenga');
    expect(product.price).toBe(1299);
    expect(product.inventoryQuantity).toBe(5);
  });

  test('rejects webhook with invalid HMAC signature (401)', async () => {
    const rawBody = JSON.stringify(orderWebhookPayload);

    const res = await request(app)
      .post('/api/v1/webhooks/shopify')
      .set('Content-Type', 'application/json')
      .set('X-Shopify-Topic', 'orders/create')
      .set('X-Shopify-Webhook-Id', 'wh-evt-invalid-hmac')
      .set('X-Shopify-Hmac-SHA256', signPayload(rawBody, 'wrong-secret'))
      .send(rawBody);

    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);

    const count = await WebhookEvent.countDocuments();
    expect(count).toBe(0);
  });

  test('prevents duplicate webhook events from being stored or processed twice', async () => {
    const rawBody = JSON.stringify(orderWebhookPayload);
    const hmac = signPayload(rawBody);
    const eventId = 'wh-evt-duplicate-1';

    const first = await request(app)
      .post('/api/v1/webhooks/shopify')
      .set('Content-Type', 'application/json')
      .set('X-Shopify-Topic', 'orders/create')
      .set('X-Shopify-Webhook-Id', eventId)
      .set('X-Shopify-Hmac-SHA256', hmac)
      .send(rawBody);

    const second = await request(app)
      .post('/api/v1/webhooks/shopify')
      .set('Content-Type', 'application/json')
      .set('X-Shopify-Topic', 'orders/create')
      .set('X-Shopify-Webhook-Id', eventId)
      .set('X-Shopify-Hmac-SHA256', hmac)
      .send(rawBody);

    expect(first.status).toBe(202);
    expect(second.status).toBe(200);
    expect(second.body.data.duplicate).toBe(true);

    await webhookQueue.drain();
    await waitForEventStatus(eventId, 'completed');

    const eventCount = await WebhookEvent.countDocuments({ eventId });
    const orderCount = await Order.countDocuments({ externalOrderId: String(orderWebhookPayload.id) });
    expect(eventCount).toBe(1);
    expect(orderCount).toBe(1);
  });

  test('retries failed event with exponential backoff and succeeds on retry', async () => {
    const eventId = 'wh-evt-retry-succeeds';
    await WebhookEvent.create({
      eventId,
      topic: 'orders/create',
      shopDomain: 'test.myshopify.com',
      payload: orderWebhookPayload,
      hmacVerified: true,
      status: 'queued',
      maxAttempts: 3,
    });

    let callCount = 0;
    const flakyHandlers = {
      'orders/create': async () => {
        callCount += 1;
        if (callCount === 1) {
          throw new Error('Transient MongoDB timeout');
        }
        return { recovered: true };
      },
    };

    const firstAttempt = await processWebhookEvent(eventId, {
      handlers: flakyHandlers,
      baseDelayMs: 50,
      scheduleRetry: false,
    });

    expect(firstAttempt.status).toBe('failed');
    expect(firstAttempt.attempts).toBe(1);
    expect(firstAttempt.lastError).toBe('Transient MongoDB timeout');
    expect(firstAttempt.nextRetryAt).not.toBeNull();
    expect(firstAttempt.errorHistory).toHaveLength(1);

    const secondAttempt = await processWebhookEvent(eventId, {
      handlers: flakyHandlers,
      baseDelayMs: 50,
      scheduleRetry: false,
    });

    expect(secondAttempt.status).toBe('completed');
    expect(secondAttempt.attempts).toBe(2);
    expect(secondAttempt.nextRetryAt).toBeNull();
    expect(secondAttempt.lastError).toBeNull();
  });

  test('moves event to dead_letter after reaching maximum retry attempts', async () => {
    const eventId = 'wh-evt-dead-letter';
    await WebhookEvent.create({
      eventId,
      topic: 'products/update',
      shopDomain: 'test.myshopify.com',
      payload: productWebhookPayload,
      hmacVerified: true,
      status: 'queued',
      maxAttempts: 3,
    });

    const failingHandlers = {
      'products/update': async () => {
        throw new Error('Permanent downstream failure');
      },
    };

    const attempt1 = await processWebhookEvent(eventId, {
      handlers: failingHandlers,
      baseDelayMs: 10,
      scheduleRetry: false,
    });
    expect(attempt1.status).toBe('failed');
    expect(attempt1.attempts).toBe(1);

    const attempt2 = await processWebhookEvent(eventId, {
      handlers: failingHandlers,
      baseDelayMs: 10,
      scheduleRetry: false,
    });
    expect(attempt2.status).toBe('failed');
    expect(attempt2.attempts).toBe(2);

    const attempt3 = await processWebhookEvent(eventId, {
      handlers: failingHandlers,
      baseDelayMs: 10,
      scheduleRetry: false,
    });
    expect(attempt3.status).toBe('dead_letter');
    expect(attempt3.attempts).toBe(3);
    expect(attempt3.nextRetryAt).toBeNull();
    expect(attempt3.errorHistory).toHaveLength(3);

    // Further calls must not reprocess a dead-letter event automatically.
    const attempt4 = await processWebhookEvent(eventId, {
      handlers: failingHandlers,
      baseDelayMs: 10,
      scheduleRetry: false,
    });
    expect(attempt4).toBeNull();
  });

  test('restricts webhook monitoring status endpoint to admins and reports accurate metrics', async () => {
    const customerReg = await request(app).post('/api/v1/auth/register').send({
      name: 'Customer',
      email: 'customer@couture.test',
      password: 'Password123!',
    });

    const forbiddenRes = await request(app)
      .get('/api/v1/webhooks/status')
      .set('Authorization', `Bearer ${customerReg.body.data.token}`);
    expect(forbiddenRes.status).toBe(403);

    await User.findOneAndUpdate({ email: 'customer@couture.test' }, { $set: { role: 'admin' } });

    await WebhookEvent.create([
      {
        eventId: 'stat-1',
        topic: 'orders/create',
        payload: orderWebhookPayload,
        hmacVerified: true,
        status: 'completed',
        attempts: 2,
        processingDurationMs: 42,
      },
      {
        eventId: 'stat-2',
        topic: 'products/update',
        payload: productWebhookPayload,
        hmacVerified: true,
        status: 'dead_letter',
        attempts: 3,
        maxAttempts: 3,
        processingDurationMs: 18,
      },
    ]);

    const statusRes = await request(app)
      .get('/api/v1/webhooks/status')
      .set('Authorization', `Bearer ${customerReg.body.data.token}`);

    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.totalReceived).toBe(2);
    expect(statusRes.body.data.successfulProcessing).toBe(1);
    expect(statusRes.body.data.deadLetterEvents).toBe(1);
    expect(statusRes.body.data.totalRetries).toBe(3);
    expect(statusRes.body.data.averageProcessingDurationMs).toBe(30);
    expect(statusRes.body.data.queue.durable).toBe(false);
  });
});
