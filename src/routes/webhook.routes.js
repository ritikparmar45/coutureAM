import { Router } from 'express';
import * as webhookController from '../controllers/webhook.controller.js';
import { authenticate, authorize } from '../middleware/auth.middleware.js';

const router = Router();

// Public ingestion endpoint authenticated strictly via Shopify HMAC-SHA256 signature.
router.post('/shopify', webhookController.handleShopifyWebhook);

// Administrative monitoring & dead-letter management endpoints.
router.get('/status', authenticate, authorize('admin'), webhookController.getWebhookStatus);
router.get('/events', authenticate, authorize('admin'), webhookController.listWebhookEvents);
router.post(
  '/events/:eventId/retry',
  authenticate,
  authorize('admin'),
  webhookController.retryDeadLetterEvent
);

export default router;
