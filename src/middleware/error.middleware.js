import { ApiError } from '../utils/ApiError.js';
import { config } from '../config/env.js';

export const notFoundHandler = (req, _res, next) => {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
};

export const errorHandler = (err, _req, res, _next) => {
  let error = err;

  // Mongoose invalid ObjectId
  if (err.name === 'CastError') {
    error = ApiError.badRequest(`Invalid value for field '${err.path}'`);
  }
  // Mongoose validation error
  else if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors || {}).map((item) => ({
      field: item.path,
      message: item.message,
    }));
    error = ApiError.badRequest('Database validation failed', errors);
  }
  // MongoDB duplicate key error
  else if (err.code === 11000) {
    const fields = Object.keys(err.keyPattern || {});
    error = ApiError.conflict(`Duplicate value for field(s): ${fields.join(', ')}`);
  }
  // Invalid JSON body syntax
  else if (err.type === 'entity.parse.failed') {
    error = ApiError.badRequest('Malformed JSON payload');
  }
  // Unexpected non-operational errors
  else if (!(err instanceof ApiError)) {
    error = new ApiError(
      err.statusCode || 500,
      config.isProduction ? 'Internal server error' : err.message || 'Internal server error',
      [],
      'INTERNAL_ERROR'
    );
  }

  const responsePayload = {
    success: false,
    statusCode: error.statusCode,
    message: error.message,
    ...(error.code ? { code: error.code } : {}),
    errors: error.errors || [],
  };

  if (!config.isProduction && !config.isTest && error.statusCode >= 500) {
    responsePayload.stack = err.stack;
  }

  res.status(error.statusCode).json(responsePayload);
};
