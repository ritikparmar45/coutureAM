import mongoose from 'mongoose';

/**
 * Lightweight Product projection updated by Shopify `products/update` webhooks.
 */
const productSchema = new mongoose.Schema(
  {
    shopifyProductId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    vendor: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      trim: true,
      default: 'active',
    },
    price: {
      type: Number,
      min: 0,
      default: 0,
    },
    inventoryQuantity: {
      type: Number,
      default: 0,
    },
    rawUpdatedAt: {
      type: Date,
      default: null,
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

export const Product = mongoose.model('Product', productSchema);
