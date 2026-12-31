import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import swaggerUi from 'swagger-ui-express';
import { config } from './config/env.js';
import { getDatabaseHealth } from './config/database.js';
import { swaggerSpec } from './config/swagger.js';
import { generalLimiter } from './middleware/rateLimit.middleware.js';
import { errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import authRoutes from './routes/auth.routes.js';
import orderRoutes from './routes/order.routes.js';
import webhookRoutes from './routes/webhook.routes.js';
import { ApiResponse } from './utils/ApiResponse.js';

const app = express();

// Trust reverse proxy headers (required for accurate client IPs in Render/load balancers).
app.set('trust proxy', 1);

// Security headers
app.use(helmet());

// Secure CORS configuration
app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser clients (Postman, curl, server-to-server webhooks) with no Origin header.
      if (!origin) return callback(null, true);
      if (config.cors.allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
  })
);

// Preserve exact raw request body strictly for Shopify HMAC signature verification.
app.use(
  '/api/v1/webhooks',
  express.json({
    limit: '1mb',
    verify: (req, _res, buf) => {
      req.rawBody = buf;
    },
  })
);

// Standard JSON body parsing for all other routes.
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Health check endpoint (excluded from rate limiting for uptime probes).
app.get('/api/v1/health', (_req, res) => {
  const dbHealth = getDatabaseHealth();
  const isHealthy = dbHealth.readyState === 1;
  return ApiResponse.send(
    res,
    isHealthy ? 200 : 503,
    {
      status: isHealthy ? 'healthy' : 'degraded',
      service: 'code-to-couture-backend',
      environment: config.env,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      database: dbHealth,
    },
    isHealthy ? 'Service is healthy' : 'Service is degraded'
  );
});

// Root welcome metadata
app.get('/', (_req, res) =>
  ApiResponse.send(
    res,
    200,
    {
      service: 'Code To Couture Backend API',
      version: '1.0.0',
      docs: '/api-docs',
      health: '/api/v1/health',
    },
    'Welcome to the Code To Couture Backend API'
  )
);

// OpenAPI / Swagger UI documentation
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, { explorer: true }));
app.get('/api-docs.json', (_req, res) => res.json(swaggerSpec));

// General API rate limiter
app.use('/api/v1', generalLimiter);

// API v1 Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/orders', orderRoutes);
app.use('/api/v1/webhooks', webhookRoutes);

// 404 & Centralized Error Handling
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
