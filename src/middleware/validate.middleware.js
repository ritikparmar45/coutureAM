import { ApiError } from '../utils/ApiError.js';

/**
 * Validates request body, params, and query using a Zod schema.
 * Stores parsed output on `req.validated` to stay fully compatible with Express 5
 * (where `req.query` is a read-only getter).
 */
export const validate = (schema) => (req, _res, next) => {
  const result = schema.safeParse({
    body: req.body,
    params: req.params,
    query: req.query,
  });

  if (!result.success) {
    const errors = result.error.issues.map((issue) => ({
      field: issue.path.slice(1).join('.') || issue.path.join('.'),
      message: issue.message,
    }));
    return next(ApiError.badRequest('Validation failed', errors));
  }

  req.validated = {
    body: result.data.body ?? req.body,
    params: result.data.params ?? req.params,
    query: result.data.query ?? req.query,
  };

  if (result.data.body !== undefined) {
    req.body = result.data.body;
  }

  return next();
};
