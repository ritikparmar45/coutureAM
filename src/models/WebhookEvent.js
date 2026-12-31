import mongoose from 'mongoose';

export const WEBHOOK_TOPICS = ['orders/create', 'products/update'];

export const WEBHOOK_STATUSES = [
  'received',
  'queued',
  'processing',
  'completed',
  'failed',
  'dead_letter',
];

const errorHistorySchema = new mongoose.Schema(
  {
    attempt: { type: Number, required: true },
    message: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const webhookEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: [true, 'Webhook event ID is required'],
      unique: true,
      trim: true,
    },
    topic: {
      type: String,
      required: [true, 'Webhook topic is required'],
      enum: WEBHOOK_TOPICS,
      index: true,
    },
    shopDomain: {
      type: String,
      trim: true,
      default: 'unknown',
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    hmacVerified: {
      type: Boolean,
      required: true,
      default: false,
    },
    status: {
      type: String,
      enum: WEBHOOK_STATUSES,
      default: 'received',
      index: true,
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    maxAttempts: {
      type: Number,
      default: 3,
      min: 1,
    },
    nextRetryAt: {
      type: Date,
      default: null,
      index: true,
    },
    lastError: {
      type: String,
      default: null,
    },
    errorHistory: {
      type: [errorHistorySchema],
      default: [],
    },
    processingStartedAt: {
      type: Date,
      default: null,
    },
    processedAt: {
      type: Date,
      default: null,
    },
    processingDurationMs: {
      type: Number,
      default: null,
      min: 0,
    },
    resultSummary: {
      type: mongoose.Schema.Types.Mixed,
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

webhookEventSchema.index({ status: 1, nextRetryAt: 1 });
webhookEventSchema.index({ createdAt: -1 });

export const WebhookEvent = mongoose.model('WebhookEvent', webhookEventSchema);
