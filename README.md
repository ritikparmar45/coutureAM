# Code To Couture — Order Management & Shopify Webhook Backend API

A production-ready Node.js & Express backend built for the **Code To Couture** Backend Developer technical assignment. It implements a secure, validated **Order Management REST API** with JWT authentication, MongoDB-backed **idempotency**, tiered **rate limiting**, and an **HMAC-verified Shopify Webhook Processing Architecture** featuring deduplication, asynchronous queuing, exponential backoff retries, dead-letter isolation, and admin monitoring.

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [Assignment Objectives](#2-assignment-objectives)
3. [Tech Stack](#3-tech-stack)
4. [Project Architecture](#4-project-architecture)
5. [Folder Structure](#5-folder-structure)
6. [Installation Instructions](#6-installation-instructions)
7. [Environment Variable Setup](#7-environment-variable-setup)
8. [MongoDB Setup](#8-mongodb-setup)
9. [Running Locally](#9-running-locally)
10. [API Endpoints & Examples](#10-api-endpoints--examples)
11. [Authentication & Security](#11-authentication--security)
12. [Order Lifecycle & Business Rules](#12-order-lifecycle--business-rules)
13. [Idempotency Implementation](#13-idempotency-implementation)
14. [Rate Limiting](#14-rate-limiting)
15. [Testing Instructions](#15-testing-instructions)
16. [Swagger Documentation & Postman](#16-swagger-documentation--postman)
17. [Deployment Instructions (Render)](#17-deployment-instructions-render)
18. [Shopify Webhook Architecture](#18-shopify-webhook-architecture)
19. [System Design Decisions](#19-system-design-decisions)
20. [Trade-offs & Limitations](#20-trade-offs--limitations)

---

## 1. Project Overview

This service provides two core capabilities:

- **Order Management System (REST API):** Secure lifecycle management for customer orders with server-side financial calculations, strict state-machine transitions, pagination/search/filtering, and idempotent order creation.
- **Shopify Webhook Ingestion & Processing:** Fast, HMAC-authenticated webhook receiver for `orders/create` and `products/update`, backed by unique-index deduplication, asynchronous queue processing, exponential backoff retries, dead-letter tracking, and real-time admin monitoring endpoints.

## 2. Assignment Objectives

- Build a clean modular MVC + Service-Layer backend (thin controllers, isolated business logic).
- Enforce JWT authentication, bcrypt password hashing, Zod validation, Helmet, CORS, and centralized error handling.
- Implement server-side total calculation (never trust client-submitted totals).
- Implement bonus features: **Idempotency-Key** support for order creation and **tiered rate limiting**.
- Design and implement a reliable Shopify webhook processing pipeline with a **PNG architecture diagram**.
- Provide automated Jest + Supertest integration tests against an isolated in-memory MongoDB instance.
- Ship complete **OpenAPI/Swagger** docs, an importable **Postman collection**, and **Render deployment** readiness.

## 3. Tech Stack

- **Runtime:** Node.js (`>=20`, ES Modules)
- **Framework:** Express 5
- **Database & ODM:** MongoDB Atlas / MongoDB + Mongoose 8
- **Authentication:** JSON Web Tokens (`jsonwebtoken`) + `bcryptjs`
- **Validation:** Zod
- **Security:** Helmet, CORS, `express-rate-limit`, `crypto.timingSafeEqual`
- **Documentation:** Swagger / OpenAPI 3.0 (`swagger-ui-express`) + Postman Collection v2.1
- **Testing:** Jest 29 + Supertest 7 + `mongodb-memory-server`
- **Environment:** `dotenv`

## 4. Project Architecture

```
Client / Shopify
   │
   ▼
Express Router + Middleware (Helmet, CORS, Rate Limiter, Auth, Zod Validation)
   │
   ▼
Controllers (thin HTTP layer — parse validated inputs, return ApiResponse)
   │
   ▼
Services (business logic, state transitions, idempotency, HMAC, retry/DLQ)
   │
   ▼
Models / Mongoose (schemas, unique indexes, TTL indexes, pre-validate hooks)
   │
   ▼
MongoDB Atlas
```

For the full webhook processing diagram and deep architectural breakdown, see [docs/system-design.md](./docs/system-design.md) and [docs/webhook-architecture.png](./docs/webhook-architecture.png).

## 5. Folder Structure

```
src/
  config/
    database.js          # Mongoose connection, health state, graceful disconnect
    env.js               # Centralized validated environment configuration
    swagger.js           # Complete OpenAPI 3.0 specification
  controllers/
    auth.controller.js
    order.controller.js
    webhook.controller.js
  middleware/
    auth.middleware.js   # JWT verification & role authorization
    error.middleware.js  # Centralized error handler & 404 handler
    rateLimit.middleware.js
    validate.middleware.js
  models/
    IdempotencyKey.js    # Compound unique index + TTL expiry
    Order.js             # State machine + server-side pre-validate totals
    Product.js           # Projection updated by products/update webhook
    User.js              # bcrypt password hashing + safe toJSON transform
    WebhookEvent.js      # Unique eventId index, retry/DLQ metadata
  routes/
    auth.routes.js
    order.routes.js
    webhook.routes.js
  services/
    auth.service.js
    order.service.js
    webhook.service.js
    webhookQueue.service.js
  tests/
    auth.test.js
    order.test.js
    rateLimit.test.js
    setup.js
    webhook.test.js
  utils/
    ApiError.js
    ApiResponse.js
    asyncHandler.js
    generateOrderNumber.js
    hashPayload.js
  validators/
    auth.validator.js
    order.validator.js
    webhook.validator.js
  app.js
  server.js
docs/
  system-design.md
  webhook-architecture.png
postman/
  Code-To-Couture-API.postman_collection.json
scripts/
  generate_diagram.py
.env.example
.gitignore
jest.config.js
package.json
README.md
```

## 6. Installation Instructions

```bash
git clone <your-repo-url>
cd couture
npm install
```

## 7. Environment Variable Setup

Copy `.env.example` to `.env` and populate your values:

```bash
cp .env.example .env
```

| Variable | Description | Default |
| --- | --- | --- |
| `NODE_ENV` | `development`, `test`, or `production` | `development` |
| `PORT` | HTTP server port | `5000` |
| `MONGODB_URI` | MongoDB Atlas or local connection string | *(required)* |
| `JWT_SECRET` | Secret for signing JWTs (min 32 chars in prod) | *(required)* |
| `JWT_EXPIRES_IN` | Token lifetime (e.g. `1d`, `12h`) | `1d` |
| `SEED_ADMIN_NAME` | Optional initial admin display name | `System Admin` |
| `SEED_ADMIN_EMAIL` | Optional initial admin email (only seeded if password also set) | *(empty)* |
| `SEED_ADMIN_PASSWORD` | Optional initial admin password | *(empty)* |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:3000,http://localhost:5000` |
| `RATE_LIMIT_WINDOW_MS` | General limiter window in ms | `900000` (15m) |
| `RATE_LIMIT_MAX_REQUESTS` | Max general requests per window | `100` |
| `AUTH_RATE_LIMIT_WINDOW_MS` | Auth limiter window in ms | `900000` (15m) |
| `AUTH_RATE_LIMIT_MAX_REQUESTS` | Max auth attempts per window | `20` |
| `ORDER_WRITE_RATE_LIMIT_WINDOW_MS` | Order write limiter window in ms | `900000` (15m) |
| `ORDER_WRITE_RATE_LIMIT_MAX_REQUESTS` | Max order writes per window | `60` |
| `IDEMPOTENCY_TTL_HOURS` | Retention time for idempotency keys | `24` |
| `SHOPIFY_WEBHOOK_SECRET` | Shopify webhook signing secret for HMAC-SHA256 | *(required in prod)* |
| `WEBHOOK_QUEUE_DRIVER` | Queue adapter identifier | `in_memory` |
| `WEBHOOK_MAX_RETRIES` | Max processing attempts before `dead_letter` | `3` |
| `WEBHOOK_RETRY_BASE_DELAY_MS` | Base backoff delay in ms | `1000` |

Generate a strong `JWT_SECRET` with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

## 8. MongoDB Setup

1. Create a free cluster on [MongoDB Atlas](https://www.mongodb.com/atlas).
2. Create a database user with read/write access and add your IP (or `0.0.0.0/0` for Render deployments) to Network Access.
3. Copy the SRV connection string into `MONGODB_URI`.
4. Note: In production (`autoIndex: false`), ensure indexes are created during deployment migrations or initial index sync (`Model.syncIndexes()`).

## 9. Running Locally

```bash
# Development mode with auto-reload
npm run dev

# Production mode
npm start
```

Verify the server:

```bash
curl http://localhost:5000/api/v1/health
```

## 10. API Endpoints & Examples

| Method | Endpoint | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Health check & DB connectivity |
| `POST` | `/api/v1/auth/register` | Public | Register new user (`customer`) |
| `POST` | `/api/v1/auth/login` | Public | Authenticate and receive JWT |
| `GET` | `/api/v1/auth/me` | Bearer JWT | Get current user profile |
| `POST` | `/api/v1/orders` | Bearer JWT | Create order (supports `Idempotency-Key`) |
| `GET` | `/api/v1/orders` | Bearer JWT | List orders (`page`, `limit`, `email`, `status`, `sortBy`, `sortOrder`) |
| `GET` | `/api/v1/orders/:id` | Bearer JWT | Get order by MongoDB ObjectId |
| `PUT` | `/api/v1/orders/:id` | Bearer JWT | Update order & validate status transition |
| `PATCH` | `/api/v1/orders/:id/cancel` | Bearer JWT | Cancel order |
| `POST` | `/api/v1/webhooks/shopify` | Shopify HMAC | Ingest `orders/create` / `products/update` |
| `GET` | `/api/v1/webhooks/status` | Admin JWT | Aggregated webhook monitoring metrics |
| `GET` | `/api/v1/webhooks/events` | Admin JWT | List webhook events (`status`, `topic`, pagination) |
| `POST` | `/api/v1/webhooks/events/:eventId/retry` | Admin JWT | Re-queue a `dead_letter` webhook event |

### Create Order Example

```bash
curl -X POST http://localhost:5000/api/v1/orders \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <TOKEN>" \
  -H "Idempotency-Key: order-req-2026-001" \
  -d '{
    "customerName": "Riya Kapoor",
    "customerEmail": "riya@example.com",
    "customerContact": { "phone": "+91-9876543210", "address": "42 Linking Road, Mumbai" },
    "items": [
      { "productName": "Embroidered Silk Kurta", "productId": "SKU-KR-101", "quantity": 2, "unitPrice": 149.99 }
    ]
  }'
```

### Consistent Response Format

```json
{
  "success": true,
  "statusCode": 201,
  "message": "Order created successfully",
  "data": {
    "_id": "...",
    "orderNumber": "CTC-20261231-A9F2C1",
    "totalAmount": 299.98,
    "status": "pending"
  }
}
```

## 11. Authentication & Security

- Passwords hashed with `bcryptjs` (10 rounds in dev/test, 12 rounds in production) and excluded by default (`select: false`).
- Stateless JWT Bearer tokens issued on register/login.
- All order endpoints require authentication; customers can only access their own orders, while admins can access all orders and webhook monitoring endpoints.
- **No hardcoded credentials:** Default admin seeding runs strictly when both `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are set via environment variables.
- Security headers enforced via `helmet()`.
- CORS origins explicitly allowlisted via `CORS_ORIGINS`.

## 12. Order Lifecycle & Business Rules

Allowed statuses: `pending`, `paid`, `shipped`, `cancelled`.

```
pending ──► paid ──► shipped (terminal)
   │          │
   ▼          ▼
cancelled (terminal)
```

Enforced rules:
- Totals (`lineTotal`, `totalAmount`) are **always calculated server-side** using Zod omission + service calculation + Mongoose `pre('validate')` hook.
- Invalid MongoDB ObjectIds return `400 Bad Request`.
- Missing orders return `404 Not Found`.
- Zero/negative quantities or negative prices return `400 Bad Request`.
- Cannot update a `cancelled` order (`409 Conflict`).
- Cannot modify or cancel a `shipped` order (`409 Conflict`).
- Invalid status transitions (e.g., `pending → shipped`) return `409 Conflict`.

## 13. Idempotency Implementation

`POST /api/v1/orders` accepts an optional `Idempotency-Key` header:

1. Canonicalizes the JSON payload (recursive sorted keys) and computes a SHA-256 `requestHash`.
2. Inserts a lock record into MongoDB (`IdempotencyKey` collection) with a unique compound index on `{ userId, key, endpoint }` and a TTL expiry index on `expiresAt`.
3. If MongoDB returns duplicate key error `11000` (including concurrent duplicate requests):
   - Different `requestHash` → rejects with `409 Conflict` (`IDEMPOTENCY_PAYLOAD_MISMATCH`).
   - Status `completed` → replays the stored original response (`201`) with header `Idempotent-Replayed: true`.
   - Status `processing` → rejects safely with `409 Conflict` (`IDEMPOTENCY_IN_PROGRESS`).
4. If order creation throws an error, the incomplete `processing` lock is removed so the client can safely retry.

## 14. Rate Limiting

Centralized in `src/middleware/rateLimit.middleware.js` returning `HTTP 429` with standard `RateLimit-*` headers:

- **General API limiter:** 100 requests / 15 min per IP
- **Auth endpoints (`/register`, `/login`):** 20 requests / 15 min per IP
- **Order write endpoints (`POST`, `PUT`, `PATCH /orders`):** 60 requests / 15 min per IP
- **Health check (`/api/v1/health`):** Exempt from rate limiting for uptime monitors

## 15. Testing Instructions

Automated tests use **Jest**, **Supertest**, and an isolated **mongodb-memory-server** instance — production databases are never touched.

```bash
# Run all tests
npm test

# Run with coverage report
npm run test:coverage
```

## 16. Swagger Documentation & Postman

- **Interactive Swagger UI:** `GET /api-docs`
- **Raw OpenAPI JSON:** `GET /api-docs.json`
- **Postman Collection:** Import [postman/Code-To-Couture-API.postman_collection.json](./postman/Code-To-Couture-API.postman_collection.json). Configure `BASE_URL` (local or deployed Render URL) and `TOKEN` (automatically populated by the Login request test script).

## 17. Deployment Instructions (Render)

> Note: This application is prepared for Render deployment but has **not** been deployed automatically in this workspace.

1. Push this repository to GitHub (ensure `.env` is ignored).
2. In the [Render Dashboard](https://dashboard.render.com/), click **New → Web Service** and connect your GitHub repository.
3. Configure service settings:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/v1/health`
4. Add all environment variables from `.env.example` under **Environment** (set `NODE_ENV=production`, a strong `JWT_SECRET`, your MongoDB Atlas `MONGODB_URI`, `SHOPIFY_WEBHOOK_SECRET`, and `CORS_ORIGINS`).
5. Click **Create Web Service**.
6. Once deployed, verify:
   - `GET https://<your-service>.onrender.com/api/v1/health`
   - `GET https://<your-service>.onrender.com/api-docs`

## 18. Shopify Webhook Architecture

See the full architecture diagram and deep dive in [docs/system-design.md](./docs/system-design.md):

![Shopify Webhook Processing Architecture](./docs/webhook-architecture.png)

## 19. System Design Decisions

- **Express 5 + Zod `req.validated`:** Avoids mutating Express 5's read-only `req.query` getter.
- **Dedicated raw-body parser on `/api/v1/webhooks`:** Guarantees exact HMAC-SHA256 verification without buffering raw bodies for unrelated endpoints.
- **Two-layer webhook deduplication:** Unique DB index on `eventId` + idempotent upserts on `externalOrderId` / `shopifyProductId`.
- **Queue Adapter Abstraction:** Decouples HTTP ingestion from worker execution so swapping `InMemoryWebhookQueue` for **BullMQ + Redis** requires no controller or domain-logic changes.
- **Graceful Shutdown:** Handles `SIGTERM`/`SIGINT`, closes HTTP listener, clears pending timers, drains in-flight webhook jobs, and closes MongoDB cleanly.

## 20. Trade-offs & Limitations

- The local `InMemoryWebhookQueue` is **not durable** across process restarts; production deployments should swap in **BullMQ + Redis** for guaranteed durability and horizontal worker scaling.
- Rate limiting uses the default in-memory store; multi-instance deployments should configure `rate-limit-redis`.
- Webhook admin monitoring uses HTTP polling; production setups can add structured JSON logging (`pino`), Prometheus metrics, and dead-letter alerting.
- A stuck-event visibility-timeout sweeper is recommended for recovering events left in `processing` if a worker container crashes mid-job.
#   c o u t u r e A M  
 