import rateLimit from 'express-rate-limit';
import { config } from '../config/env.js';

const createRateLimitHandler = (message) => (req, res, _next, options) => {
  res.status(options.statusCode).json({
    success: false,
    statusCode: options.statusCode,
    code: 'RATE_LIMIT_EXCEEDED',
    message,
    errors: [
      {
        retryAfterSeconds: Math.ceil(options.windowMs / 1000),
      },
    ],
  });
};

export const createLimiter = ({ windowMs, max, message, skipInTest = true }) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => skipInTest && config.isTest,
    handler: createRateLimitHandler(message),
  });

export const generalLimiter = createLimiter({
  windowMs: config.rateLimit.general.windowMs,
  max: config.rateLimit.general.max,
  message: 'Too many requests from this IP. Please try again later.',
});

export const authLimiter = createLimiter({
  windowMs: config.rateLimit.auth.windowMs,
  max: config.rateLimit.auth.max,
  message: 'Too many authentication attempts. Please try again later.',
});

export const orderWriteLimiter = createLimiter({
  windowMs: config.rateLimit.orderWrite.windowMs,
  max: config.rateLimit.orderWrite.max,
  message: 'Too many order write requests. Please slow down and try again later.',
});
