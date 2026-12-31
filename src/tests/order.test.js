import request from 'supertest';
import mongoose from 'mongoose';
import app from '../app.js';
import { Order } from '../models/Order.js';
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

const registerAndGetToken = async (overrides = {}) => {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({
      name: 'Riya Kapoor',
      email: 'riya@couture.test',
      password: 'Password123!',
      ...overrides,
    });
  return res.body.data.token;
};

const sampleOrderPayload = {
  customerName: 'Riya Kapoor',
  customerEmail: 'riya@couture.test',
  customerContact: {
    phone: '+91-9876543210',
    address: '42 Linking Road, Mumbai',
  },
  items: [
    {
      productName: 'Embroidered Silk Kurta',
      productId: 'SKU-KR-101',
      quantity: 2,
      unitPrice: 149.99,
    },
    {
      productName: 'Zari Dupatta',
      productId: 'SKU-DP-204',
      quantity: 1,
      unitPrice: 59.5,
    },
  ],
};

describe('Order Management API', () => {
  test('creates an order and calculates totalAmount strictly on the server', async () => {
    const token = await registerAndGetToken();

    const res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...sampleOrderPayload,
        totalAmount: 1.0, // Malicious client total must be ignored
      });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.orderNumber).toMatch(/^CTC-\d{8}-[A-F0-9]{6}$/);
    expect(res.body.data.totalAmount).toBe(359.48);
    expect(res.body.data.items[0].lineTotal).toBe(299.98);
    expect(res.body.data.status).toBe('pending');
  });

  test('fetches orders with pagination, email search, and status filter', async () => {
    const token = await registerAndGetToken();

    await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send(sampleOrderPayload);

    await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        ...sampleOrderPayload,
        customerEmail: 'other@couture.test',
        status: 'paid',
      });

    const filtered = await request(app)
      .get('/api/v1/orders?page=1&limit=10&email=other@couture.test&status=paid')
      .set('Authorization', `Bearer ${token}`);

    expect(filtered.status).toBe(200);
    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.data[0].customerEmail).toBe('other@couture.test');
    expect(filtered.body.meta.pagination.total).toBe(1);
  });

  test('fetches a single order by ID', async () => {
    const token = await registerAndGetToken();
    const created = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send(sampleOrderPayload);

    const orderId = created.body.data._id;
    const res = await request(app)
      .get(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data._id).toBe(orderId);
  });

  test('returns 404 for non-existent order and 400 for invalid ObjectId', async () => {
    const token = await registerAndGetToken();
    const missingId = new mongoose.Types.ObjectId().toString();

    const notFoundRes = await request(app)
      .get(`/api/v1/orders/${missingId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(notFoundRes.status).toBe(404);

    const badIdRes = await request(app)
      .get('/api/v1/orders/not-a-valid-id')
      .set('Authorization', `Bearer ${token}`);
    expect(badIdRes.status).toBe(400);
  });

  test('updates an order and recalculates totals', async () => {
    const token = await registerAndGetToken();
    const created = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send(sampleOrderPayload);

    const orderId = created.body.data._id;
    const res = await request(app)
      .put(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        status: 'paid',
        items: [
          {
            productName: 'Embroidered Silk Kurta',
            quantity: 3,
            unitPrice: 100,
          },
        ],
        totalAmount: 5, // Must be ignored
      });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('paid');
    expect(res.body.data.totalAmount).toBe(300);
  });

  test('cancels an order and blocks subsequent updates', async () => {
    const token = await registerAndGetToken();
    const created = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send(sampleOrderPayload);

    const orderId = created.body.data._id;
    const cancelRes = await request(app)
      .patch(`/api/v1/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${token}`);

    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('cancelled');

    const updateCancelledRes = await request(app)
      .put(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ customerName: 'New Name' });

    expect(updateCancelledRes.status).toBe(409);
  });

  test('rejects invalid input (negative price, zero quantity, empty items)', async () => {
    const token = await registerAndGetToken();

    const res = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send({
        customerName: 'Riya Kapoor',
        customerEmail: 'riya@couture.test',
        items: [{ productName: 'Item', quantity: 0, unitPrice: -50 }],
      });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errors.length).toBeGreaterThanOrEqual(2);
  });

  test('enforces valid status transitions and blocks changes after shipping', async () => {
    const token = await registerAndGetToken();
    const created = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .send(sampleOrderPayload);

    const orderId = created.body.data._id;

    // pending -> shipped directly is invalid
    const invalidJump = await request(app)
      .put(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'shipped' });
    expect(invalidJump.status).toBe(409);
    expect(invalidJump.body.code).toBe('INVALID_STATUS_TRANSITION');

    // pending -> paid -> shipped is valid
    await request(app)
      .put(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'paid' });

    const shipRes = await request(app)
      .put(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'shipped' });
    expect(shipRes.status).toBe(200);

    // Cannot update shipped order
    const modifyShipped = await request(app)
      .put(`/api/v1/orders/${orderId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ customerName: 'Blocked Edit' });
    expect(modifyShipped.status).toBe(409);

    // Cannot cancel shipped order
    const cancelShipped = await request(app)
      .patch(`/api/v1/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${token}`);
    expect(cancelShipped.status).toBe(409);
  });

  test('rejects unauthorized write operations with 401', async () => {
    const id = new mongoose.Types.ObjectId().toString();

    const createRes = await request(app).post('/api/v1/orders').send(sampleOrderPayload);
    expect(createRes.status).toBe(401);

    const updateRes = await request(app).put(`/api/v1/orders/${id}`).send({ status: 'paid' });
    expect(updateRes.status).toBe(401);

    const cancelRes = await request(app).patch(`/api/v1/orders/${id}/cancel`);
    expect(cancelRes.status).toBe(401);
  });

  test('handles idempotent duplicate order creation and returns original response', async () => {
    const token = await registerAndGetToken();
    const idempotencyKey = 'idem-order-key-12345';

    const first = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', idempotencyKey)
      .send(sampleOrderPayload);

    const second = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', idempotencyKey)
      .send(sampleOrderPayload);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.body.data._id).toBe(first.body.data._id);
    expect(second.body.data.orderNumber).toBe(first.body.data.orderNumber);

    const count = await Order.countDocuments();
    expect(count).toBe(1);
  });

  test('rejects reuse of the same Idempotency-Key with a different payload', async () => {
    const token = await registerAndGetToken();
    const idempotencyKey = 'idem-mismatch-key-999';

    const first = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', idempotencyKey)
      .send(sampleOrderPayload);
    expect(first.status).toBe(201);

    const mismatch = await request(app)
      .post('/api/v1/orders')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', idempotencyKey)
      .send({
        ...sampleOrderPayload,
        customerName: 'Completely Different Customer',
      });

    expect(mismatch.status).toBe(409);
    expect(mismatch.body.code).toBe('IDEMPOTENCY_PAYLOAD_MISMATCH');

    const count = await Order.countDocuments();
    expect(count).toBe(1);
  });

  test('handles concurrent identical idempotent requests without creating duplicate orders', async () => {
    const token = await registerAndGetToken();
    const idempotencyKey = 'idem-concurrent-key-777';

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', idempotencyKey)
        .send(sampleOrderPayload),
      request(app)
        .post('/api/v1/orders')
        .set('Authorization', `Bearer ${token}`)
        .set('Idempotency-Key', idempotencyKey)
        .send(sampleOrderPayload),
    ]);

    const statuses = [resA.status, resB.status].sort();
    expect(statuses[0]).toBe(201);
    expect([201, 409]).toContain(statuses[1]);

    const count = await Order.countDocuments();
    expect(count).toBe(1);
  });

  test('exposes Swagger OpenAPI JSON specification and UI', async () => {
    const specRes = await request(app).get('/api-docs.json');
    expect(specRes.status).toBe(200);
    expect(specRes.body.openapi).toBe('3.0.3');
    expect(specRes.body.paths['/api/v1/orders']).toBeDefined();

    const uiRes = await request(app).get('/api-docs/');
    expect(uiRes.status).toBe(200);
    expect(uiRes.text).toContain('swagger-ui');
  });

  test('health check returns 200 and connected database status', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('healthy');
    expect(res.body.data.database.status).toBe('connected');
  });
});
