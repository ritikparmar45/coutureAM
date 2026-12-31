import crypto from 'crypto';

/**
 * Produces a deterministic SHA-256 hash of a JSON payload by sorting object keys recursively.
 * Ensures { a: 1, b: 2 } and { b: 2, a: 1 } produce identical hashes for idempotency checks.
 */
const canonicalize = (value) => {
  if (Array.isArray(value)) {
    return value.map(canonicalize);
  }
  if (value !== null && typeof value === 'object' && !(value instanceof Date)) {
    return Object.keys(value)
      .sort()
      .reduce((acc, key) => {
        if (value[key] !== undefined) {
          acc[key] = canonicalize(value[key]);
        }
        return acc;
      }, {});
  }
  return value;
};

export const hashPayload = (payload) => {
  const normalized = JSON.stringify(canonicalize(payload));
  return crypto.createHash('sha256').update(normalized).digest('hex');
};
