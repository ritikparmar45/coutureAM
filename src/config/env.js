import dotenv from 'dotenv';

dotenv.config();

const parseIntEnv = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const parseOrigins = (value) => {
  if (!value) return ['http://localhost:3000', 'http://localhost:5000'];
  return value
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

export const config = {
  env: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isTest: process.env.NODE_ENV === 'test',
  port: parseIntEnv(process.env.PORT, 5000),

  mongoUri: process.env.MONGODB_URI || '',

  jwt: {
    secret: process.env.JWT_SECRET || (process.env.NODE_ENV === 'test' ? 'test-jwt-secret-key-min-32-characters-long' : ''),
    expiresIn: process.env.JWT_EXPIRES_IN || '1d',
  },

  seedAdmin: {
    name: process.env.SEED_ADMIN_NAME || 'System Admin',
    email: process.env.SEED_ADMIN_EMAIL || '',
    password: process.env.SEED_ADMIN_PASSWORD || '',
  },

  cors: {
    allowedOrigins: parseOrigins(process.env.CORS_ORIGINS),
  },

  rateLimit: {
    general: {
      windowMs: parseIntEnv(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
      max: parseIntEnv(process.env.RATE_LIMIT_MAX_REQUESTS, 100),
    },
    auth: {
      windowMs: parseIntEnv(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
      max: parseIntEnv(process.env.AUTH_RATE_LIMIT_MAX_REQUESTS, 20),
    },
    orderWrite: {
      windowMs: parseIntEnv(process.env.ORDER_WRITE_RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000),
      max: parseIntEnv(process.env.ORDER_WRITE_RATE_LIMIT_MAX_REQUESTS, 60),
    },
  },

  idempotency: {
    ttlHours: parseIntEnv(process.env.IDEMPOTENCY_TTL_HOURS, 24),
  },

  shopify: {
    webhookSecret:
      process.env.SHOPIFY_WEBHOOK_SECRET ||
      (process.env.NODE_ENV === 'test' ? 'test-shopify-webhook-secret-key' : ''),
    queueDriver: process.env.WEBHOOK_QUEUE_DRIVER || 'in_memory',
    maxRetries: parseIntEnv(process.env.WEBHOOK_MAX_RETRIES, 3),
    retryBaseDelayMs: parseIntEnv(process.env.WEBHOOK_RETRY_BASE_DELAY_MS, 1000),
    pollIntervalMs: parseIntEnv(process.env.WEBHOOK_POLL_INTERVAL_MS, 1000),
  },
};

export const validateRuntimeConfig = () => {
  const missing = [];
  if (!config.mongoUri) missing.push('MONGODB_URI');
  if (!config.jwt.secret) missing.push('JWT_SECRET');
  if (!config.shopify.webhookSecret && config.isProduction) {
    missing.push('SHOPIFY_WEBHOOK_SECRET');
  }

  if (missing.length > 0 && !config.isTest) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  if (config.isProduction && config.jwt.secret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters long in production.');
  }
};
