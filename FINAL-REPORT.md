# FINAL REPORT — Code To Couture Backend Assignment

## 1. Executive Summary

A complete, production-ready Node.js & Express 5 backend (ES Modules) has been implemented and verified in this workspace. It fulfills all mandatory and bonus requirements of the **Code To Couture** Backend Developer technical assignment, including:

- **Order Management REST API** with server-side financial calculations, strict state-machine rules, pagination/search/filtering, and MongoDB ObjectId validation.
- **JWT Authentication & Security** with bcrypt password hashing, RBAC (`customer` / `admin`), Helmet, allowlisted CORS, Zod validation, and env-only admin seeding.
- **Bonus: Idempotent Order Creation** via `Idempotency-Key` header persisted in MongoDB with canonical SHA-256 request hashing, TTL cleanup, and concurrent duplicate protection.
- **Bonus: Tiered Rate Limiting** returning structured HTTP 429 responses for general, auth, and order write endpoints.
- **Shopify Webhook System** with raw-body HMAC-SHA256 verification (`crypto.timingSafeEqual`), Zod validation, unique-index deduplication, asynchronous queue adapter abstraction, exponential backoff retries, dead-letter state + manual replay API, and real-time admin monitoring endpoints.
- **System Design Diagram:** Crisp 200-DPI PNG generated at `docs/webhook-architecture.png` and embedded inside `docs/system-design.md` and `README.md`.
- **OpenAPI/Swagger & Postman:** Interactive docs at `/api-docs`, OpenAPI JSON at `/api-docs.json`, and validated Postman collection at `postman/Code-To-Couture-API.postman_collection.json`.

---

## 2. Features Implemented

| Area | Status | Notes |
| --- | --- | --- |
| Modular MVC + Service Layer | Completed | Thin controllers, isolated services, centralized config & error handling |
| Order Management REST API | Completed | Server-side `lineTotal` & `totalAmount` calculation in Zod + service + Mongoose hook |
| Order Business Rules | Completed | Valid state machine (`pending → paid → shipped`, `pending/paid → cancelled`), blocks edits on cancelled/shipped orders |
| JWT Auth + bcryptjs | Completed | Register, Login, Me; passwords excluded (`select: false`); no hardcoded credentials |
| Idempotency (`Idempotency-Key`) | Completed | Compound unique index `{ userId, key, endpoint }`, SHA-256 payload mismatch rejection (409), replay header `Idempotent-Replayed: true`, TTL auto-expiry |
| Rate Limiting | Completed | Centralized in `rateLimit.middleware.js` with distinct general, auth, and order write limits |
| Shopify Webhook Receiver | Completed | Dedicated raw-body JSON parser on `/api/v1/webhooks`, constant-time HMAC check, `orders/create` & `products/update` Zod schemas |
| Duplicate Event Prevention | Completed | Unique index on `WebhookEvent.eventId` + atomic worker claim lock + idempotent upserts on `externalOrderId` / `shopifyProductId` |
| Retry + Exponential Backoff + DLQ | Completed | Configurable `WEBHOOK_MAX_RETRIES`, `baseDelayMs * 2^(attempt-1)`, `dead_letter` transition, error audit trail, admin replay endpoint |
| Webhook Monitoring | Completed | Admin-only aggregated metrics (`totalReceived`, `successfulProcessing`, `failedProcessing`, `pendingEvents`, `deadLetterEvents`, `totalRetries`, avg/max duration, queue status) |
| Architecture Diagram PNG | Completed | `docs/webhook-architecture.png` (603 KB), visually verified with zero overlapping labels |
| Swagger / OpenAPI 3.0 | Completed | `/api-docs` and `/api-docs.json` covering all 11 paths & error schemas |
| Postman Collection v2.1 | Completed | `postman/Code-To-Couture-API.postman_collection.json` (4 folders, 18 requests, configurable `BASE_URL` & `TOKEN`) |
| Render Deployment Readiness | Completed | `start` script, `trust proxy`, `PORT`, MongoDB Atlas support, graceful shutdown, health check, `.env.example`, Render steps in `README.md` |

---

## 3. API Endpoints

| Method | Endpoint | Auth | Status Codes |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | `200`, `503` |
| `POST` | `/api/v1/auth/register` | Public | `201`, `400`, `409`, `429` |
| `POST` | `/api/v1/auth/login` | Public | `200`, `400`, `401`, `429` |
| `GET` | `/api/v1/auth/me` | Bearer JWT | `200`, `401` |
| `POST` | `/api/v1/orders` | Bearer JWT | `201`, `400`, `401`, `409`, `429` |
| `GET` | `/api/v1/orders` | Bearer JWT | `200`, `401` |
| `GET` | `/api/v1/orders/:id` | Bearer JWT | `200`, `400`, `401`, `403`, `404` |
| `PUT` | `/api/v1/orders/:id` | Bearer JWT | `200`, `400`, `401`, `403`, `404`, `409`, `429` |
| `PATCH` | `/api/v1/orders/:id/cancel` | Bearer JWT | `200`, `400`, `401`, `403`, `404`, `409`, `429` |
| `POST` | `/api/v1/webhooks/shopify` | Shopify HMAC | `200` (duplicate), `202`, `400`, `401` |
| `GET` | `/api/v1/webhooks/status` | Admin JWT | `200`, `401`, `403` |
| `GET` | `/api/v1/webhooks/events` | Admin JWT | `200`, `401`, `403` |
| `POST` | `/api/v1/webhooks/events/:eventId/retry` | Admin JWT | `202`, `401`, `403`, `404` |
| `GET` | `/api-docs` | Public | `200` |
| `GET` | `/api-docs.json` | Public | `200` |

---

## 4. Automated Test Results

Executed via `npm test` using Jest 29, Supertest 7, and isolated `mongodb-memory-server` (no production database used):

- **Test Suites:** `4 passed, 4 total`
- **Tests:** `28 passed, 28 total`
- **Total Time:** `25.679 s`

| Test Suite | Tests | Result |
| --- | --- | --- |
| `src/tests/auth.test.js` | 6 | PASS |
| `src/tests/order.test.js` | 14 | PASS |
| `src/tests/webhook.test.js` | 7 | PASS |
| `src/tests/rateLimit.test.js` | 1 | PASS |

### Key Verified Behaviors
- Registration password hashing, duplicate email rejection (`409`), login success/failure (`401`), unauthorized `/me` (`401`), authorized `/me` (`200`).
- Server-side order total calculation ignoring malicious client `totalAmount`.
- Pagination, customer email search, status filter, ObjectId validation (`400`), missing order (`404`).
- Valid/invalid status transitions, blocking edits after `cancelled` or `shipped`, blocking cancel after `shipped`.
- Unauthorized order writes rejected (`401`).
- Sequential & concurrent idempotent order creation without duplicates, plus `409` on payload mismatch.
- HTTP `429` structured response from rate limiter.
- Valid Shopify HMAC acceptance (`202`) + async processing of `orders/create` & `products/update`.
- Invalid Shopify HMAC rejection (`401`).
- Duplicate webhook deduplication (`200`, single DB record & single order upsert).
- Retry with exponential backoff succeeding on retry.
- Dead-letter transition after max attempts (`3`) and refusal of automatic reprocessing.
- Admin-only RBAC on webhook monitoring status (`403` for customers, accurate stats for admins).
- Swagger OpenAPI JSON (`200`, `3.0.3`) and Swagger UI (`200`).

---

## 5. Security Measures

- `bcryptjs` password hashing (12 rounds in production, 10 in dev/test).
- `jsonwebtoken` Bearer authentication with environment-based secret validation (min 32 chars in production).
- Role-based authorization (`customer` vs `admin`) and order ownership checks.
- Strict raw-body `HMAC-SHA256` verification using `crypto.timingSafeEqual`.
- `helmet()` HTTP security headers and allowlisted `CORS_ORIGINS`.
- Tiered `express-rate-limit` protecting auth and order write routes.
- Zod input validation preventing invalid quantities, negative prices, and client-tampered totals.
- No hardcoded secrets or credentials anywhere in the repository.

---

## 6. Known Limitations & Remaining Manual Steps

1. **In-Memory Queue Durability:** `InMemoryWebhookQueue` is intentionally documented as non-durable (`durable: false`) for local dev/testing. Production deployments should plug in **BullMQ + Redis**.
2. **External Credentials Required for Live Run:** A real `.env` file with a **MongoDB Atlas** `MONGODB_URI`, strong `JWT_SECRET`, and `SHOPIFY_WEBHOOK_SECRET` must be configured by the developer (not fabricated in this repo).
3. **Production Deployment Not Executed:** The app is prepared for **Render** deployment, which requires the user to push to GitHub, create the Web Service on Render, configure environment variables, and verify `/api/v1/health` and `/api-docs` on the deployed URL.
4. **Live MongoDB Atlas Smoke Test:** Tests verified full Mongoose/MongoDB behavior against `mongodb-memory-server`. Once `MONGODB_URI` is set in `.env`, run `npm start` and hit `/api/v1/health` to confirm Atlas connectivity.
5. **Distributed Rate Limiting:** Use a Redis store (`rate-limit-redis`) when horizontally scaling across multiple instances.
6. **Production Audit Note:** `npm install` reported 5 indirect audit advisories from transitive dev dependencies (`glob`/`inflight` via Jest). Running `npm audit` is recommended when upgrading major versions in production.

---

## 7. Exact Commands to Run the Project

```bash
# 1. Install dependencies
npm install

# 2. Configure environment variables
cp .env.example .env
# Edit .env with your MONGODB_URI, JWT_SECRET, and SHOPIFY_WEBHOOK_SECRET

# 3. Run automated test suite (isolated in-memory MongoDB)
npm test

# 4. Run development server (auto-reload)
npm run dev

# 5. Run production server
npm start
```
