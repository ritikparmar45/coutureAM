import { z } from 'zod';
import mongoose from 'mongoose';
import { ORDER_STATUSES } from '../models/Order.js';

const objectIdSchema = z
  .string()
  .refine((value) => mongoose.Types.ObjectId.isValid(value), {
    message: 'Invalid order ID format',
  });

const orderItemSchema = z.object({
  productName: z
    .string({ required_error: 'Product name is required' })
    .trim()
    .min(1, 'Product name cannot be empty')
    .max(200, 'Product name cannot exceed 200 characters'),
  productId: z.string().trim().max(100).optional(),
  quantity: z
    .number({ required_error: 'Quantity is required', invalid_type_error: 'Quantity must be a number' })
    .int('Quantity must be an integer')
    .min(1, 'Quantity must be at least 1'),
  unitPrice: z
    .number({ required_error: 'Unit price is required', invalid_type_error: 'Unit price must be a number' })
    .min(0, 'Unit price cannot be negative')
    .finite('Unit price must be a finite number'),
});

const customerContactSchema = z
  .object({
    phone: z.string().trim().max(30).optional(),
    address: z.string().trim().max(500).optional(),
  })
  .optional();

/**
 * Notice `totalAmount` and `lineTotal` are intentionally omitted from the Zod schema.
 * Zod strips unknown fields by default, and the backend always computes totals from `items`.
 */
export const createOrderSchema = z.object({
  body: z.object({
    customerName: z
      .string({ required_error: 'Customer name is required' })
      .trim()
      .min(2, 'Customer name must be at least 2 characters long')
      .max(150, 'Customer name cannot exceed 150 characters'),
    customerEmail: z
      .string({ required_error: 'Customer email is required' })
      .trim()
      .toLowerCase()
      .email('Please provide a valid customer email'),
    customerContact: customerContactSchema,
    items: z
      .array(orderItemSchema, { required_error: 'Order items are required' })
      .min(1, 'Order must contain at least one item'),
    status: z.enum(['pending', 'paid']).optional(),
  }),
});

export const updateOrderSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
  body: z
    .object({
      customerName: z.string().trim().min(2).max(150).optional(),
      customerEmail: z.string().trim().toLowerCase().email().optional(),
      customerContact: customerContactSchema,
      items: z.array(orderItemSchema).min(1, 'Order must contain at least one item').optional(),
      status: z.enum(ORDER_STATUSES).optional(),
    })
    .refine((data) => Object.keys(data).length > 0, {
      message: 'At least one updatable field must be provided',
    }),
});

export const getOrderByIdSchema = z.object({
  params: z.object({
    id: objectIdSchema,
  }),
});

export const listOrdersSchema = z.object({
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(10),
    email: z.string().trim().toLowerCase().optional(),
    status: z.enum(ORDER_STATUSES).optional(),
    sortBy: z.enum(['createdAt', 'updatedAt', 'totalAmount']).default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).default('desc'),
  }),
});
