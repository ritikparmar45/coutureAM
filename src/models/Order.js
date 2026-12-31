import mongoose from 'mongoose';

export const ORDER_STATUSES = ['pending', 'paid', 'shipped', 'cancelled'];

/**
 * Valid status transition state machine.
 * - pending   -> paid, cancelled
 * - paid      -> shipped, cancelled
 * - shipped   -> (terminal; no further changes allowed)
 * - cancelled -> (terminal; no further changes allowed)
 */
export const ORDER_STATUS_TRANSITIONS = {
  pending: ['paid', 'cancelled'],
  paid: ['shipped', 'cancelled'],
  shipped: [],
  cancelled: [],
};

export const roundCurrency = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

export const calculateOrderTotals = (items = []) => {
  const normalizedItems = items.map((item) => {
    const quantity = Number(item.quantity);
    const unitPrice = roundCurrency(item.unitPrice);
    const lineTotal = roundCurrency(quantity * unitPrice);
    return {
      productName: item.productName,
      ...(item.productId ? { productId: item.productId } : {}),
      quantity,
      unitPrice,
      lineTotal,
    };
  });

  const totalAmount = roundCurrency(
    normalizedItems.reduce((sum, item) => sum + item.lineTotal, 0)
  );

  return { items: normalizedItems, totalAmount };
};

const orderItemSchema = new mongoose.Schema(
  {
    productName: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
      maxlength: [200, 'Product name cannot exceed 200 characters'],
    },
    productId: {
      type: String,
      trim: true,
      maxlength: [100, 'Product ID cannot exceed 100 characters'],
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Quantity must be at least 1'],
      validate: {
        validator: Number.isInteger,
        message: 'Quantity must be a whole number',
      },
    },
    unitPrice: {
      type: Number,
      required: [true, 'Unit price is required'],
      min: [0, 'Unit price cannot be negative'],
    },
    lineTotal: {
      type: Number,
      required: true,
      min: [0, 'Line total cannot be negative'],
    },
  },
  { _id: false }
);

const customerContactSchema = new mongoose.Schema(
  {
    phone: {
      type: String,
      trim: true,
      maxlength: [30, 'Phone number cannot exceed 30 characters'],
    },
    address: {
      type: String,
      trim: true,
      maxlength: [500, 'Address cannot exceed 500 characters'],
    },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      index: true,
      default: null,
    },
    source: {
      type: String,
      enum: ['api', 'shopify_webhook'],
      default: 'api',
    },
    externalOrderId: {
      type: String,
      trim: true,
      default: undefined,
    },
    customerName: {
      type: String,
      required: [true, 'Customer name is required'],
      trim: true,
      maxlength: [150, 'Customer name cannot exceed 150 characters'],
    },
    customerEmail: {
      type: String,
      required: [true, 'Customer email is required'],
      lowercase: true,
      trim: true,
      index: true,
    },
    customerContact: {
      type: customerContactSchema,
      default: undefined,
    },
    items: {
      type: [orderItemSchema],
      required: [true, 'At least one order item is required'],
      validate: {
        validator: (items) => Array.isArray(items) && items.length > 0,
        message: 'Order must contain at least one item',
      },
    },
    totalAmount: {
      type: Number,
      required: true,
      min: [0, 'Total amount cannot be negative'],
    },
    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: 'pending',
      index: true,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

orderSchema.index({ externalOrderId: 1 }, { unique: true, sparse: true });
orderSchema.index({ createdAt: -1 });

// Always recompute line totals and order total server-side before validation.
orderSchema.pre('validate', function recomputeTotals(next) {
  if (Array.isArray(this.items) && this.items.length > 0) {
    const computed = calculateOrderTotals(this.items);
    this.items = computed.items;
    this.totalAmount = computed.totalAmount;
  }
  next();
});

export const Order = mongoose.model('Order', orderSchema);
