import { z } from 'zod';

export const shopifyOrderCreatePayloadSchema = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  email: z.string().trim().email('Valid email is required in orders/create payload').optional(),
  customer: z
    .object({
      first_name: z.string().optional(),
      last_name: z.string().optional(),
      email: z.string().email().optional(),
      phone: z.string().nullable().optional(),
    })
    .optional(),
  line_items: z
    .array(
      z.object({
        product_id: z.union([z.number(), z.string()]).nullable().optional(),
        title: z.string().min(1, 'Line item title is required'),
        quantity: z.number().int().min(1),
        price: z.union([z.number(), z.string()]).transform((val) => {
          const parsed = Number(val);
          if (!Number.isFinite(parsed) || parsed < 0) {
            throw new Error('Invalid line item price');
          }
          return parsed;
        }),
      })
    )
    .min(1, 'At least one line item is required'),
  financial_status: z.string().optional(),
});

export const shopifyProductUpdatePayloadSchema = z.object({
  id: z.union([z.number(), z.string()]).transform(String),
  title: z.string().min(1, 'Product title is required'),
  vendor: z.string().optional(),
  status: z.string().optional(),
  updated_at: z.string().optional(),
  variants: z
    .array(
      z.object({
        price: z.union([z.number(), z.string()]).optional(),
        inventory_quantity: z.number().int().optional(),
      })
    )
    .optional(),
});

export const webhookPayloadValidators = {
  'orders/create': shopifyOrderCreatePayloadSchema,
  'products/update': shopifyProductUpdatePayloadSchema,
};
