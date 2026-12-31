import { Router } from 'express';
import * as orderController from '../controllers/order.controller.js';
import { authenticate } from '../middleware/auth.middleware.js';
import { orderWriteLimiter } from '../middleware/rateLimit.middleware.js';
import { validate } from '../middleware/validate.middleware.js';
import {
  createOrderSchema,
  getOrderByIdSchema,
  listOrdersSchema,
  updateOrderSchema,
} from '../validators/order.validator.js';

const router = Router();

// All order routes require authentication to protect customer PII and write operations.
router.use(authenticate);

router.post('/', orderWriteLimiter, validate(createOrderSchema), orderController.createOrder);
router.get('/', validate(listOrdersSchema), orderController.getOrders);
router.get('/:id', validate(getOrderByIdSchema), orderController.getOrderById);
router.put('/:id', orderWriteLimiter, validate(updateOrderSchema), orderController.updateOrder);
router.patch(
  '/:id/cancel',
  orderWriteLimiter,
  validate(getOrderByIdSchema),
  orderController.cancelOrder
);

export default router;
