import crypto from 'crypto';
import { config } from '../config/env.js';
import { WebhookEvent, WEBHOOK_TOPICS } from '../models/WebhookEvent.js';
import { Order, calculateOrderTotals } from '../models/Order.js';
import { Product } from '../models/Product.js';
import { ApiError } from '../utils/ApiError.js';
import { generateOrderNumber } from '../utils/generateOrderNumber.js';
import { webhookPayloadValidators } from '../validators/webhook.validator.js';
import { webhookQueue } from './webhookQueue.service.js';

/**
 * Verifies the Shopify webhook HMAC-SHA256 signature against the RAW request body buffer.
 * Uses constant-time comparison to defend against timing attacks.
 */
export const verifyShopifyHmac = (rawBody, hmacHeader, secret = config.shopify.webhookSecret) => {
  if (!secret || !hmacHeader || !rawBody || !Buffer.isBuffer(rawBody)) {
    return false;
  }

  const computedDigest = crypto
    .createHmac('sha256', secret)
    .update(rawBody)
    .digest('base64');

  const computedBuffer = Buffer.from(computedDigest, 'utf8');
  const receivedBuffer = Buffer.from(String(hmacHeader).trim(), 'utf8');

  if (computedBuffer.length !== receivedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(computedBuffer, receivedBuffer);
};

export const calculateExponentialBackoffMs = (
  attempt,
  baseDelayMs = config.shopify.retryBaseDelayMs
) => baseDelayMs * Math.pow(2, Math.max(0, attempt - 1));

const handleOrderCreateWebhook = async (payload) => {
  const email = payload.email || payload.customer?.email || 'unknown@shopify-customer.local';
  const fullName = [payload.customer?.first_name, payload.customer?.last_name]
    .filter(Boolean)
    .join(' ')
    .trim();

  const itemsInput = payload.line_items.map((item) => ({
    productName: item.title,
    ...(item.product_id ? { productId: String(item.product_id) } : {}),
    quantity: item.quantity,
    unitPrice: Number(item.price),
  }));

  const { items, totalAmount } = calculateOrderTotals(itemsInput);
  const status = payload.financial_status === 'paid' ? 'paid' : 'pending';

  // Idempotent upsert keyed on Shopify's external order ID.
  const order = await Order.findOneAndUpdate(
    { externalOrderId: String(payload.id) },
    {
      $setOnInsert: {
        orderNumber: generateOrderNumber(),
        source: 'shopify_webhook',
        externalOrderId: String(payload.id),
      },
      $set: {
        customerName: fullName || 'Shopify Customer',
        customerEmail: email.toLowerCase(),
        ...(payload.customer?.phone ? { customerContact: { phone: payload.customer.phone } } : {}),
        items,
        totalAmount,
        status,
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  return {
    resourceType: 'order',
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    totalAmount: order.totalAmount,
  };
};

const handleProductUpdateWebhook = async (payload) => {
  const primaryVariant = payload.variants?.[0];
  const parsedPrice = primaryVariant?.price !== undefined ? Number(primaryVariant.price) : 0;
  const inventoryQuantity = primaryVariant?.inventory_quantity ?? 0;

  const product = await Product.findOneAndUpdate(
    { shopifyProductId: String(payload.id) },
    {
      $set: {
        title: payload.title,
        vendor: payload.vendor || '',
        status: payload.status || 'active',
        price: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
        inventoryQuantity,
        rawUpdatedAt: payload.updated_at ? new Date(payload.updated_at) : new Date(),
      },
    },
    { upsert: true, new: true, runValidators: true }
  );

  return {
    resourceType: 'product',
    productId: product._id.toString(),
    shopifyProductId: product.shopifyProductId,
    title: product.title,
  };
};

/**
 * Default topic handlers map. Kept injectable via `webhookHandlers` for clean unit testing
 * of retry/dead-letter transitions without putting test backdoors in production payloads.
 */
export const webhookHandlers = {
  'orders/create': handleOrderCreateWebhook,
  'products/update': handleProductUpdateWebhook,
};

/**
 * Processes a persisted WebhookEvent with atomic locking, execution timing,
 * exponential backoff retries, and dead-letter transition once maxAttempts is reached.
 */
export const processWebhookEvent = async (
  eventId,
  options = {
    handlers: webhookHandlers,
    baseDelayMs: config.shopify.retryBaseDelayMs,
    scheduleRetry: true,
  }
) => {
  const handlers = options.handlers || webhookHandlers;
  const baseDelayMs = options.baseDelayMs ?? config.shopify.retryBaseDelayMs;
  const shouldScheduleRetry = options.scheduleRetry !== false;

  const startedAt = new Date();
  const event = await WebhookEvent.findOneAndUpdate(
    {
      eventId,
      status: { $in: ['received', 'queued', 'failed'] },
    },
    {
      $set: {
        status: 'processing',
        processingStartedAt: startedAt,
      },
      $inc: { attempts: 1 },
    },
    { new: true }
  );

  // Event does not exist, is already completed, dead-lettered, or claimed by another worker.
  if (!event) {
    return null;
  }

  try {
    const handler = handlers[event.topic];
    if (!handler) {
      throw new Error(`No processor registered for webhook topic '${event.topic}'`);
    }

    const resultSummary = await handler(event.payload, event);
    const finishedAt = new Date();
    const processingDurationMs = Math.max(0, finishedAt.getTime() - startedAt.getTime());

    const updated = await WebhookEvent.findByIdAndUpdate(
      event._id,
      {
        $set: {
          status: 'completed',
          processedAt: finishedAt,
          processingDurationMs,
          nextRetryAt: null,
          lastError: null,
          resultSummary,
        },
      },
      { new: true }
    );

    return updated.toJSON();
  } catch (err) {
    const failedAt = new Date();
    const processingDurationMs = Math.max(0, failedAt.getTime() - startedAt.getTime());
    const errorMessage = err?.message || 'Unknown webhook processing error';
    const reachedMaxAttempts = event.attempts >= event.maxAttempts;

    const nextStatus = reachedMaxAttempts ? 'dead_letter' : 'failed';
    const backoffDelayMs = reachedMaxAttempts
      ? null
      : calculateExponentialBackoffMs(event.attempts, baseDelayMs);
    const nextRetryAt = reachedMaxAttempts ? null : new Date(Date.now() + backoffDelayMs);

    const updated = await WebhookEvent.findByIdAndUpdate(
      event._id,
      {
        $set: {
          status: nextStatus,
          lastError: errorMessage,
          nextRetryAt,
          processingDurationMs,
        },
        $push: {
          errorHistory: {
            attempt: event.attempts,
            message: errorMessage,
            timestamp: failedAt,
          },
        },
      },
      { new: true }
    );

    if (!reachedMaxAttempts && shouldScheduleRetry && backoffDelayMs !== null) {
      webhookQueue.enqueue(event.eventId, backoffDelayMs);
    }

    return updated.toJSON();
  }
};

// Register default processor on the queue adapter.
webhookQueue.setProcessor((eventId) => processWebhookEvent(eventId));

/**
 * Receives, authenticates (HMAC), validates, deduplicates, persists, and enqueues
 * an incoming Shopify webhook event before returning a fast acknowledgment.
 */
export const receiveShopifyWebhook = async ({ rawBody, headers, payload }) => {
  const hmacHeader = headers['x-shopify-hmac-sha256'];
  const topic = headers['x-shopify-topic'];
  const eventId = headers['x-shopify-webhook-id'];
  const shopDomain = headers['x-shopify-shop-domain'] || 'unknown';

  const hmacValid = verifyShopifyHmac(rawBody, hmacHeader);
  if (!hmacValid) {
    throw ApiError.unauthorized('Invalid Shopify webhook HMAC signature.');
  }

  if (!eventId || !String(eventId).trim()) {
    throw ApiError.badRequest('Missing required header: X-Shopify-Webhook-Id.');
  }

  if (!topic || !WEBHOOK_TOPICS.includes(topic)) {
    throw ApiError.badRequest(
      `Unsupported webhook topic '${topic || ''}'. Supported topics: ${WEBHOOK_TOPICS.join(', ')}.`
    );
  }

  const validator = webhookPayloadValidators[topic];
  const validationResult = validator.safeParse(payload);
  if (!validationResult.success) {
    const errors = validationResult.error.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
    throw ApiError.badRequest('Invalid webhook payload.', errors);
  }

  let event;
  try {
    event = await WebhookEvent.create({
      eventId: String(eventId).trim(),
      topic,
      shopDomain: String(shopDomain).trim(),
      payload: validationResult.data,
      hmacVerified: true,
      status: 'queued',
      maxAttempts: config.shopify.maxRetries,
    });
  } catch (err) {
    if (err.code === 11000) {
      // MongoDB unique index prevented duplicate event persistence/processing.
      return {
        duplicate: true,
        eventId: String(eventId).trim(),
        topic,
        message: 'Duplicate webhook event ignored.',
      };
    }
    throw err;
  }

  // Enqueue asynchronously so the HTTP response is returned quickly to Shopify.
  webhookQueue.enqueue(event.eventId, 0);

  return {
    duplicate: false,
    eventId: event.eventId,
    topic: event.topic,
    status: event.status,
    maxAttempts: event.maxAttempts,
    message: 'Webhook event accepted and queued for processing.',
  };
};

export const getWebhookStats = async () => {
  const [statusCounts, retryAgg, durationAgg] = await Promise.all([
    WebhookEvent.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    WebhookEvent.aggregate([
      {
        $group: {
          _id: null,
          totalReceived: { $sum: 1 },
          totalRetries: {
            $sum: {
              $cond: [{ $gt: ['$attempts', 1] }, { $subtract: ['$attempts', 1] }, 0],
            },
          },
        },
      },
    ]),
    WebhookEvent.aggregate([
      { $match: { processingDurationMs: { $ne: null } } },
      {
        $group: {
          _id: null,
          avgDurationMs: { $avg: '$processingDurationMs' },
          maxDurationMs: { $max: '$processingDurationMs' },
        },
      },
    ]),
  ]);

  const byStatus = statusCounts.reduce((acc, item) => {
    acc[item._id] = item.count;
    return acc;
  }, {});

  const pendingEvents =
    (byStatus.received || 0) + (byStatus.queued || 0) + (byStatus.processing || 0);

  return {
    totalReceived: retryAgg[0]?.totalReceived || 0,
    successfulProcessing: byStatus.completed || 0,
    failedProcessing: byStatus.failed || 0,
    pendingEvents,
    deadLetterEvents: byStatus.dead_letter || 0,
    totalRetries: retryAgg[0]?.totalRetries || 0,
    averageProcessingDurationMs: durationAgg[0]?.avgDurationMs
      ? Math.round(durationAgg[0].avgDurationMs)
      : 0,
    maxProcessingDurationMs: durationAgg[0]?.maxDurationMs || 0,
    breakdownByStatus: {
      received: byStatus.received || 0,
      queued: byStatus.queued || 0,
      processing: byStatus.processing || 0,
      completed: byStatus.completed || 0,
      failed: byStatus.failed || 0,
      dead_letter: byStatus.dead_letter || 0,
    },
    queue: webhookQueue.getStatus(),
  };
};

export const listWebhookEvents = async ({ status, topic, page = 1, limit = 20 }) => {
  const filter = {};
  if (status) filter.status = status;
  if (topic) filter.topic = topic;

  const skip = (page - 1) * limit;
  const [events, total] = await Promise.all([
    WebhookEvent.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    WebhookEvent.countDocuments(filter),
  ]);

  return {
    events: events.map((event) => event.toJSON()),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
};

export const requeueDeadLetterEvent = async (eventId) => {
  const event = await WebhookEvent.findOneAndUpdate(
    { eventId, status: 'dead_letter' },
    {
      $set: {
        status: 'queued',
        attempts: 0,
        nextRetryAt: null,
      },
    },
    { new: true }
  );

  if (!event) {
    throw ApiError.notFound(`Dead-letter webhook event '${eventId}' not found.`);
  }

  webhookQueue.enqueue(event.eventId, 0);
  return event.toJSON();
};
