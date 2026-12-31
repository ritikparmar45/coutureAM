import { config } from '../config/env.js';

/**
 * Queue Adapter Interface
 * -----------------------
 * In production, replace `InMemoryWebhookQueue` with a durable BullMQ + Redis adapter:
 *
 *   import { Queue, Worker } from 'bullmq';
 *   const queue = new Queue('shopify-webhooks', { connection: redisConnection });
 *   await queue.add(eventId, { eventId }, {
 *     jobId: eventId,              // deduplication in Redis
 *     attempts: maxRetries,
 *     backoff: { type: 'exponential', delay: baseDelayMs },
 *     removeOnComplete: { count: 1000 },
 *     removeOnFail: false,         // retain for dead-letter inspection
 *   });
 *
 * The local `InMemoryWebhookQueue` below provides asynchronous dispatch and
 * exponential-backoff retry scheduling for development and automated tests.
 * IMPORTANT: It is NOT durable across process restarts or horizontally scaled instances.
 */
class InMemoryWebhookQueue {
  constructor() {
    this.driver = 'in_memory';
    this.durable = false;
    this.processor = null;
    this.timers = new Set();
    this.inFlight = new Set();
  }

  setProcessor(handler) {
    this.processor = handler;
  }

  enqueue(eventId, delayMs = 0) {
    if (!this.processor) {
      return;
    }

    const run = async () => {
      const promise = Promise.resolve()
        .then(() => this.processor(eventId))
        .catch((err) => {
          if (!config.isTest) {
            console.error(`[webhook-queue] Unhandled error processing ${eventId}:`, err.message);
          }
        })
        .finally(() => {
          this.inFlight.delete(promise);
        });

      this.inFlight.add(promise);
    };

    const timer = setTimeout(() => {
      this.timers.delete(timer);
      run();
    }, Math.max(0, delayMs));

    if (typeof timer.unref === 'function') {
      timer.unref();
    }

    this.timers.add(timer);
  }

  getStatus() {
    return {
      driver: this.driver,
      durable: this.durable,
      note: 'In-memory queue is for local development/testing only and is not durable across restarts. Use BullMQ + Redis in production.',
      scheduledJobs: this.timers.size,
      activeJobs: this.inFlight.size,
    };
  }

  async drain() {
    while (this.inFlight.size > 0) {
      await Promise.allSettled([...this.inFlight]);
    }
  }

  stop() {
    for (const timer of this.timers) {
      clearTimeout(timer);
    }
    this.timers.clear();
  }
}

export const webhookQueue = new InMemoryWebhookQueue();
