import * as webhookService from '../services/webhook.service.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const handleShopifyWebhook = asyncHandler(async (req, res) => {
  const result = await webhookService.receiveShopifyWebhook({
    rawBody: req.rawBody,
    headers: req.headers,
    payload: req.body,
  });

  const statusCode = result.duplicate ? 200 : 202;
  return ApiResponse.send(res, statusCode, result, result.message);
});

export const getWebhookStatus = asyncHandler(async (_req, res) => {
  const stats = await webhookService.getWebhookStats();
  return ApiResponse.send(res, 200, stats, 'Webhook monitoring statistics retrieved');
});

export const listWebhookEvents = asyncHandler(async (req, res) => {
  const page = Number.parseInt(req.query.page, 10) || 1;
  const limit = Math.min(Number.parseInt(req.query.limit, 10) || 20, 100);
  const { status, topic } = req.query;

  const result = await webhookService.listWebhookEvents({ status, topic, page, limit });
  return ApiResponse.send(res, 200, result.events, 'Webhook events retrieved', {
    pagination: result.pagination,
  });
});

export const retryDeadLetterEvent = asyncHandler(async (req, res) => {
  const event = await webhookService.requeueDeadLetterEvent(req.params.eventId);
  return ApiResponse.send(res, 202, event, 'Dead-letter webhook event re-queued for processing');
});
