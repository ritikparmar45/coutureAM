import * as orderService from '../services/order.service.js';
import { ApiResponse } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const createOrder = asyncHandler(async (req, res) => {
  const idempotencyKey = req.headers['idempotency-key'];
  const result = await orderService.createOrder({
    payload: req.validated.body,
    userId: req.user._id,
    idempotencyKey,
  });

  if (result.replayed) {
    res.set('Idempotent-Replayed', 'true');
  }

  return res.status(result.statusCode).json(result.responseBody);
});

export const getOrders = asyncHandler(async (req, res) => {
  const { page, limit, email, status, sortBy, sortOrder } = req.validated.query;
  const result = await orderService.getOrders({
    user: req.user,
    page,
    limit,
    email,
    status,
    sortBy,
    sortOrder,
  });

  return ApiResponse.send(res, 200, result.orders, 'Orders retrieved successfully', {
    pagination: result.pagination,
  });
});

export const getOrderById = asyncHandler(async (req, res) => {
  const order = await orderService.getOrderById({
    orderId: req.validated.params.id,
    user: req.user,
  });
  return ApiResponse.send(res, 200, order, 'Order retrieved successfully');
});

export const updateOrder = asyncHandler(async (req, res) => {
  const order = await orderService.updateOrder({
    orderId: req.validated.params.id,
    payload: req.validated.body,
    user: req.user,
  });
  return ApiResponse.send(res, 200, order, 'Order updated successfully');
});

export const cancelOrder = asyncHandler(async (req, res) => {
  const order = await orderService.cancelOrder({
    orderId: req.validated.params.id,
    user: req.user,
  });
  return ApiResponse.send(res, 200, order, 'Order cancelled successfully');
});
