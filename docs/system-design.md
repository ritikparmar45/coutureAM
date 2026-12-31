# System Design — Shopify Webhook Processing & Order Management Architecture

This document presents the architecture, reliability patterns, data flow, and production scaling blueprint for the **Code To Couture** backend system, with a deep focus on resilient **Shopify Webhook Processing**.

---

## 1. Architecture Diagram

![Shopify Webhook Processing Architecture](./webhook-architecture.png)

> The diagram above illustrates both the **synchronous ingestion pipeline** (designed to authenticate, validate, deduplicate, persist, and acknowledge quickly) and the **asynchronous worker pipeline** (handling idempotent database updates, retries with exponential backoff, dead-letter isolation, and monitoring).

---

## 2. End-to-End Webhook Flow

### A. Webhook Reception & HMAC Security
- **Endpoint:** `POST /api/v1/webhooks/shopify`
- **Raw Body Preservation:** Express mounts a dedicated `express.json({ verify })` parser strictly on `/api/v1/webhooks` to preserve the untouched raw `Buffer` (`req.rawBody`). Re-serializing parsed JSON would break Shopify's HMAC checksum due to whitespace/key-ordering differences.
- **Signature Verification:** Computes `HMAC-SHA256(rawBody, SHOPIFY_WEBHOOK_SECRET)` encoded as Base64 and compares against `X-Shopify-Hmac-SHA256` using `crypto.timingSafeEqual()` to prevent timing side-channel attacks.
- **Failure Handling:** Missing, malformed, or mismatched signatures are immediately rejected with `401 Unauthorized`.

### B. Event Validation
- Validates required headers:
  - `X-Shopify-Webhook-Id` (unique delivery identifier)
  - `X-Shopify-Topic` (`orders/create` or `products/update`)
  - `X-Shopify-Shop-Domain` (optional metadata)
- Validates the JSON payload against topic-specific **Zod** schemas (`shopifyOrderCreatePayloadSchema`, `shopifyProductUpdatePayloadSchema`).
- Invalid payloads return `400 Bad Request` and are never persisted or queued.

### C. Duplicate Event Prevention (Two Layers of Defense)
Shopify guarantees **at-least-once delivery**, meaning duplicate deliveries are expected during network hiccups or retries.

1. **Ingestion-Level Unique Index:** Every accepted webhook is inserted into MongoDB (`WebhookEvent`) with a **unique index** on `eventId` (`X-Shopify-Webhook-Id`). Duplicate deliveries trigger MongoDB error `11000`, which the API gracefully handles by returning `200 OK` (`duplicate: true`) without re-enqueuing.
2. **Processing-Level Idempotent Upserts:**
   - `orders/create` upserts by unique sparse index `externalOrderId`.
   - `products/update` upserts by unique index `shopifyProductId`.
   - Atomic `findOneAndUpdate` status transitions (`received | queued | failed -> processing`) prevent concurrent workers from double-processing the same event.

### D. Persistence Before Acknowledgment
The event document is written to MongoDB **before** returning `202 Accepted`. This ensures that even if the worker crashes after acknowledgment, the event record already exists for inspection or recovery.

---

## 3. Queue Architecture: Local Dev vs. Production (Redis + BullMQ)

The system separates ingestion from processing via a **Queue Adapter** (`src/services/webhookQueue.service.js`).

| Concern | Local Dev / Test (`InMemoryWebhookQueue`) | Production (`BullMQ + Redis`) |
| --- | --- | --- |
| **Durability** | Non-durable (in-process `setTimeout`) | Durable (Redis AOF/RDB persistence) |
| **Multi-Instance Scaling** | Single process only | Multiple stateless worker processes |
| **Deduplication** | MongoDB unique index + atomic claim | BullMQ `jobId = eventId` + MongoDB unique index |
| **Delayed Retries** | In-memory timers | Redis sorted-set delayed jobs |
| **Visibility & Ops** | Admin HTTP endpoints | BullMQ Dashboard + Admin HTTP endpoints |

> **Honest Trade-Off Note:** The local `InMemoryWebhookQueue` does **not** survive process restarts and is explicitly flagged with `durable: false` in the monitoring endpoint. In production, swap the adapter implementation to BullMQ + Redis with zero changes to controllers or business logic.

---

## 4. Retry Mechanism, Exponential Backoff & Dead-Letter State

Transient downstream errors (temporary MongoDB failovers, lock contention, network blips) should be retried without causing thundering herds or infinite loops:

- **Configurable Maximum Attempts:** `WEBHOOK_MAX_RETRIES` (default: `3`).
- **Exponential Backoff Formula:**
  $$\text{delayMs} = \text{baseDelayMs} \times 2^{(\text{attempt} - 1)}$$
  With `baseDelayMs = 1000ms`:
  - Failure #1 → retry after `1s`
  - Failure #2 → retry after `2s`
  - Failure #3 → `attempts >= maxAttempts` → transition to **`dead_letter`** (stops retrying!)
- **Error Audit Trail:** Every failed attempt appends `{ attempt, message, timestamp }` to `errorHistory`, updates `lastError`, and records `processingDurationMs`.
- **Manual Recovery:** Administrators can inspect dead-letter events via `GET /api/v1/webhooks/events?status=dead_letter` and manually re-queue fixed events via `POST /api/v1/webhooks/events/:eventId/retry`.

*(In production, adding random jitter of ±20% to backoff delays prevents synchronized retry storms.)*

---

## 5. Monitoring & Observability

Administrative endpoints (protected by JWT + `admin` role):

- `GET /api/v1/webhooks/status` — Real-time MongoDB aggregation metrics:
  - `totalReceived`
  - `successfulProcessing`
  - `failedProcessing`
  - `pendingEvents` (`received + queued + processing`)
  - `deadLetterEvents`
  - `totalRetries`
  - `averageProcessingDurationMs` and `maxProcessingDurationMs`
  - `breakdownByStatus`
  - `queue` driver status (`driver`, `durable`, `scheduledJobs`, `activeJobs`)
- `GET /api/v1/webhooks/events` — Paginated inspection filtered by `status` or `topic`.
- `POST /api/v1/webhooks/events/:eventId/retry` — Re-queues a `dead_letter` event safely.

**Production Observability Upgrades:**
- Emit structured JSON logs (`pino` + correlation `eventId` trace IDs).
- Alert via PagerDuty/Slack when `deadLetterEvents > 0` or `avgProcessingDurationMs` spikes.
- Export Prometheus metrics (`webhook_received_total`, `webhook_duration_ms`, `webhook_dlq_size`).

---

## 6. Supported Shopify Events & Business Logic

| Topic | Action | Idempotency Key |
| --- | --- | --- |
| `orders/create` | Upserts into `orders` collection with `source: 'shopify_webhook'`, server-calculated `totalAmount`, and generated `orderNumber` | `externalOrderId` (Shopify order ID) |
| `products/update` | Upserts into `products` collection with latest title, vendor, status, price, and inventory quantity | `shopifyProductId` (Shopify product ID) |

---

## 7. Security & Hardening Decisions

- **Strict raw-body HMAC verification** with constant-time comparison (`crypto.timingSafeEqual`).
- **Role-based access control** on monitoring and dead-letter replay endpoints (`admin` only).
- **JWT authentication** on all order read/write endpoints to prevent PII leakage.
- **Server-side order total calculation** preventing price tampering.
- **MongoDB-backed Idempotency-Key locking** for `POST /api/v1/orders` with canonical SHA-256 request hashing and TTL cleanup.
- **Centralized rate limiting** with distinct tiers for general API traffic, auth routes, and order write endpoints.
- **Helmet security headers**, restricted CORS origins, and `trust proxy` configuration for cloud deployments (Render).

---

## 8. Known Limitations & Future Improvements

1. **In-Memory Queue Durability:** Replace `InMemoryWebhookQueue` with BullMQ + Redis before multi-instance production rollout.
2. **Stuck-Event Sweeper:** Add a periodic recovery job to reset events stuck in `processing` longer than a visibility timeout (e.g., 5 minutes) after an abrupt container crash.
3. **Out-of-Order Events:** For `products/update`, compare `payload.updated_at` against the stored `rawUpdatedAt` so stale delayed events do not overwrite newer state.
4. **Refresh Tokens & Token Revocation:** Add short-lived access tokens paired with rotating refresh tokens stored in Redis/MongoDB for enterprise deployments.
5. **Distributed Rate Limiting:** Back `express-rate-limit` with a Redis store (`rate-limit-redis`) when scaling beyond one instance.
