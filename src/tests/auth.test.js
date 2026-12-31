import request from 'supertest';
import app from '../app.js';
import { User } from '../models/User.js';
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

describe('Authentication API', () => {
  const validUser = {
    name: 'Aarav Mehta',
    email: 'aarav@couture.test',
    password: 'StrongPassword123!',
  };

  test('registers a new user successfully and hashes password in DB', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(validUser);

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.user.email).toBe(validUser.email);
    expect(res.body.data.user.password).toBeUndefined();

    const storedUser = await User.findOne({ email: validUser.email }).select('+password');
    expect(storedUser).not.toBeNull();
    expect(storedUser.password).not.toBe(validUser.password);
    expect(storedUser.password.startsWith('$2')).toBe(true);
  });

  test('rejects duplicate email registration with 409 Conflict', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);

    const res = await request(app).post('/api/v1/auth/register').send(validUser);
    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.code).toBe('EMAIL_ALREADY_EXISTS');
  });

  test('logs in successfully with valid credentials and returns JWT', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);

    const res = await request(app).post('/api/v1/auth/login').send({
      email: validUser.email,
      password: validUser.password,
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.token).toBeDefined();
    expect(res.body.data.user.password).toBeUndefined();
  });

  test('rejects login with invalid credentials with 401 Unauthorized', async () => {
    await request(app).post('/api/v1/auth/register').send(validUser);

    const wrongPasswordRes = await request(app).post('/api/v1/auth/login').send({
      email: validUser.email,
      password: 'WrongPassword!',
    });
    expect(wrongPasswordRes.status).toBe(401);
    expect(wrongPasswordRes.body.success).toBe(false);

    const unknownEmailRes = await request(app).post('/api/v1/auth/login').send({
      email: 'nobody@couture.test',
      password: validUser.password,
    });
    expect(unknownEmailRes.status).toBe(401);
  });

  test('rejects unauthorized access to /api/v1/auth/me', async () => {
    const noHeaderRes = await request(app).get('/api/v1/auth/me');
    expect(noHeaderRes.status).toBe(401);

    const badTokenRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer not-a-real-jwt');
    expect(badTokenRes.status).toBe(401);
  });

  test('returns authenticated user profile for /api/v1/auth/me', async () => {
    const registerRes = await request(app).post('/api/v1/auth/register').send(validUser);
    const token = registerRes.body.data.token;

    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token}`);

    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe(validUser.email);
    expect(meRes.body.data.user.password).toBeUndefined();
  });
});
