// Validators — Indian vehicle number plate regex and other input checks

/**
 * Validate an Indian vehicle registration number.
 *
 * Format: 2 letters + 2 digits + 1-2 letters + 4 digits
 * Examples: MH12AB1234, DL01C0123, KA09MA9999
 *
 * @param {string} plate - The number plate string to validate
 * @returns {boolean} true if the plate matches the standard Indian format
 */
export function isValidIndianPlate(plate) {
  if (!plate || typeof plate !== 'string') return false;

  // Strip spaces and dashes, uppercase everything
  const cleaned = plate.replace(/[\s-]/g, '').toUpperCase();

  // Standard Indian format: SS DD S(S) DDDD
  const pattern = /^[A-Z]{2}\d{2}[A-Z]{1,2}\d{4}$/;
  return pattern.test(cleaned);
}

/**
 * List of allowed MIME types for image uploads.
 */
export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
];

/**
 * Maximum upload file size in bytes (10 MB).
 */
export const MAX_FILE_SIZE = 10 * 1024 * 1024;
