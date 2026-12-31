import crypto from 'crypto';

/**
 * Generates a human-readable, collision-resistant order number.
 * Format: CTC-YYYYMMDD-XXXXXX (e.g., CTC-20261231-A9F2C1)
 */
export const generateOrderNumber = (date = new Date()) => {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `CTC-${year}${month}${day}-${randomPart}`;
};
