import { config } from '../config/env.js';
import {
  Order,
  ORDER_STATUS_TRANSITIONS,
  calculateOrderTotals,
} from '../models/Order.js';
import { IdempotencyKey } from '../models/IdempotencyKey.js';
import { ApiError } from '../utils/ApiError.js';
import { generateOrderNumber } from '../utils/generateOrderNumber.js';
import { hashPayload } from '../utils/hashPayload.js';

const CREATE_ORDER_ENDPOINT = 'POST /api/v1/orders';

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const assertOrderAccess = (order, user) => {
  if (user.role === 'admin') return;
  if (!order.userId || order.userId.toString() !== user._id.toString()) {
    throw ApiError.forbidden('You do not have permission to access this order.');
  }
};

const createOrderDocumentWithRetry = async (orderData, maxAttempts = 3) => {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await Order.create({
        ...orderData,
        orderNumber: generateOrderNumber(),
      });
    } catch (err) {
      const isOrderNumberCollision =
        err.code === 11000 && err.keyPattern && err.keyPattern.orderNumber;
      if (isOrderNumberCollision && attempt < maxAttempts) {
        continue;
      }
      throw err;
    }
  }
  throw ApiError.internal('Failed to generate a unique order number.');
};

export const createOrder = async ({ payload, userId, idempotencyKey }) => {
  const normalizedKey = typeof idempotencyKey === 'string' ? idempotencyKey.trim() : '';

  if (idempotencyKey !== undefined && normalizedKey.length === 0) {
    throw ApiError.badRequest('Idempotency-Key header cannot be empty.');
  }
  if (normalizedKey.length > 255) {
    throw ApiError.badRequest('Idempotency-Key header cannot exceed 255 characters.');
  }

  let idempotencyRecord = null;
  const requestHash = normalizedKey ? hashPayload(payload) : null;

  if (normalizedKey) {
    const expiresAt = new Date(Date.now() + config.idempotency.ttlHours * 60 * 60 * 1000);

    try {
      idempotencyRecord = await IdempotencyKey.create({
        key: normalizedKey,
        userId,
        endpoint: CREATE_ORDER_ENDPOINT,
        requestHash,
        status: 'processing',
        expiresAt,
      });
    } catch (err) {
      if (err.code !== 11000) {
        throw err;
      }

      const existing = await IdempotencyKey.findOne({
        userId,
        key: normalizedKey,
        endpoint: CREATE_ORDER_ENDPOINT,
      });

      if (!existing) {
        throw ApiError.conflict(
          'Concurrent idempotent request conflict. Please retry.',
          [],
          'IDEMPOTENCY_CONFLICT'
        );
      }

      if (existing.requestHash !== requestHash) {
        throw ApiError.conflict(
          'Idempotency-Key cannot be reused with a different request payload.',
          [],
          'IDEMPOTENCY_PAYLOAD_MISMATCH'
        );
      }

      if (existing.status === 'completed') {
        return {
          replayed: true,
          statusCode: existing.responseStatus || 201,
          responseBody: existing.responseBody,
        };
      }

      throw ApiError.conflict(
        'A request with this Idempotency-Key is currently being processed. Please retry shortly.',
        [],
        'IDEMPOTENCY_IN_PROGRESS'
      );
    }
  }

  try {
    // Always compute line totals and order total server-side.
    const { items, totalAmount } = calculateOrderTotals(payload.items);

    const order = await createOrderDocumentWithRetry({
      userId,
      source: 'api',
      customerName: payload.customerName,
      customerEmail: payload.customerEmail,
      ...(payload.customerContact ? { customerContact: payload.customerContact } : {}),
      items,
      totalAmount,
      status: payload.status || 'pending',
    });

    const responseData = order.toJSON();
    const responseBody = {
      success: true,
      statusCode: 201,
      message: 'Order created successfully',
      data: responseData,
    };

    if (idempotencyRecord) {
      await IdempotencyKey.findByIdAndUpdate(idempotencyRecord._id, {
        $set: {
          status: 'completed',
          responseStatus: 201,
          responseBody,
          orderId: order._id,
        },
      });
    }

    return {
      replayed: false,
      statusCode: 201,
      responseBody,
      order: responseData,
    };
  } catch (err) {
    if (idempotencyRecord) {
      // Remove incomplete lock record so the client can safely retry with the same key.
      await IdempotencyKey.findByIdAndDelete(idempotencyRecord._id).catch(() => {});
    }
    throw err;
  }
};

export const getOrders = async ({
  user,
  page = 1,
  limit = 10,
  email,
  status,
  sortBy = 'createdAt',
  sortOrder = 'desc',
}) => {
  const filter = {};

  if (user.role !== 'admin') {
    filter.userId = user._id;
  }

  if (email) {
    filter.customerEmail = { $regex: escapeRegex(email.toLowerCase()), $options: 'i' };
  }

  if (status) {
    filter.status = status;
  }

  const skip = (page - 1) * limit;
  const sortDirection = sortOrder === 'asc' ? 1 : -1;

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ [sortBy]: sortDirection })
      .skip(skip)
      .limit(limit),
    Order.countDocuments(filter),
  ]);

  const totalPages = Math.ceil(total / limit) || 1;

  return {
    orders: orders.map((order) => order.toJSON()),
    pagination: {
      page,
      limit,
      total,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
    },
  };
};

export const getOrderById = async ({ orderId, user }) => {
  const order = await Order.findById(orderId);
  if (!order) {
    throw ApiError.notFound('Order not found.');
  }

  assertOrderAccess(order, user);
  return order.toJSON();
};

export const updateOrder = async ({ orderId, payload, user }) => {
  const order = await Order.findById(orderId);
  if (!order) {
    throw ApiError.notFound('Order not found.');
  }

  assertOrderAccess(order, user);

  if (order.status === 'cancelled') {
    throw ApiError.conflict('Cannot update a cancelled order.', [], 'ORDER_CANCELLED');
  }

  if (order.status === 'shipped') {
    throw ApiError.conflict(
      'Cannot modify an order after it has been shipped.',
      [],
      'ORDER_ALREADY_SHIPPED'
    );
  }

  if (payload.status && payload.status !== order.status) {
    const allowedNext = ORDER_STATUS_TRANSITIONS[order.status] || [];
    if (!allowedNext.includes(payload.status)) {
      throw ApiError.conflict(
        `Invalid status transition from '${order.status}' to '${payload.status}'. Allowed transitions: ${
          allowedNext.length ? allowedNext.join(', ') : 'none'
        }.`,
        [],
        'INVALID_STATUS_TRANSITION'
      );
    }
    order.status = payload.status;
  }

  if (payload.customerName !== undefined) {
    order.customerName = payload.customerName;
  }
  if (payload.customerEmail !== undefined) {
    order.customerEmail = payload.customerEmail;
  }
  if (payload.customerContact !== undefined) {
    order.customerContact = payload.customerContact;
  }
  if (payload.items !== undefined) {
    // Recompute totals strictly on the backend whenever line items change.
    const { items, totalAmount } = calculateOrderTotals(payload.items);
    order.items = items;
    order.totalAmount = totalAmount;
  }

  await order.save();
  return order.toJSON();
};

export const cancelOrder = async ({ orderId, user }) => {
  const order = await Order.findById(orderId);
  if (!order) {
    throw ApiError.notFound('Order not found.');
  }

  assertOrderAccess(order, user);

  if (order.status === 'cancelled') {
    throw ApiError.conflict('Order is already cancelled.', [], 'ORDER_ALREADY_CANCELLED');
  }

  if (order.status === 'shipped') {
    throw ApiError.conflict(
      'Cannot cancel an order that has already been shipped.',
      [],
      'ORDER_ALREADY_SHIPPED'
    );
  }

  order.status = 'cancelled';
  await order.save();
  return order.toJSON();
};
