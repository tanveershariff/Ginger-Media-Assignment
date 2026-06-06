// Sharp-based image quality checks — blur, brightness, dimensions, and duplicate detection
import sharp from 'sharp';
import { generateHash } from '../utils/hash.js';
import { query } from '../db/index.js';

/**
 * Detect if an image is blurry by analyzing pixel value variance.
 *
 * Uses Sharp's stats() to get channel means, then computes the variance
 * across those means. Low variance → the image is likely blurry because
 * sharp edges produce wider value distributions.
 *
 * @param {string} imagePath - Absolute path to the image
 * @returns {Promise<Object>} { passed, score, issue? }
 */
export async function blurDetection(imagePath) {
  const stats = await sharp(imagePath).stats();
  const sharpness = stats.sharpness;

  // Sharpness is derived from the variance of the Laplacian of the L channel.
  // Values below 1.0 indicate substantial blur.
  if (sharpness < 1.0) {
    return { passed: false, score: Math.round(sharpness * 100) / 100, issue: 'Image appears blurry' };
  }

  return { passed: true, score: Math.round(sharpness * 100) / 100, issue: null };
}

/**
 * Check if the image brightness is within an acceptable range.
 *
 * Calculates the overall mean brightness (0–255) across all channels.
 * Too dark (<40) or too bright (>240) images fail the check.
 *
 * @param {string} imagePath - Absolute path to the image
 * @returns {Promise<Object>} { passed, brightness, issue? }
 */
export async function brightnessCheck(imagePath) {
  const stats = await sharp(imagePath).stats();

  // Average the mean values across all channels for overall brightness
  const means = stats.channels.map((ch) => ch.mean);
  const brightness = Math.round(means.reduce((s, v) => s + v, 0) / means.length);

  if (brightness < 40) {
    return { passed: false, brightness, issue: 'Image too dark' };
  }

  if (brightness > 240) {
    return { passed: false, brightness, issue: 'Image overexposed' };
  }

  return { passed: true, brightness, issue: null };
}

/**
 * Validate image dimensions — reject images smaller than 200×200.
 *
 * @param {string} imagePath - Absolute path to the image
 * @returns {Promise<Object>} { passed, width, height, issue? }
 */
export async function dimensionCheck(imagePath) {
  const metadata = await sharp(imagePath).metadata();
  const { width, height } = metadata;

  if (width < 200 || height < 200) {
    return { passed: false, width, height, issue: 'Image too small' };
  }

  return { passed: true, width, height, issue: null };
}

/**
 * Check for duplicate images using perceptual hashing.
 *
 * Generates a pHash of the image and compares it against all hashes
 * stored in the database. If a match is found, the image is flagged
 * as a duplicate.
 *
 * @param {string} imagePath - Absolute path to the image
 * @param {string} jobId     - Current job's UUID (excluded from matches)
 * @returns {Promise<Object>} { passed, issue?, matchedJobId? }
 */
export async function duplicateCheck(imagePath, jobId) {
  const hash = await generateHash(imagePath);

  // Look for an existing image with the same hash (excluding the current job)
  const result = await query(
    'SELECT job_id FROM image_hashes WHERE hash_value = $1 AND job_id != $2 LIMIT 1',
    [hash, jobId]
  );

  if (result.rows.length > 0) {
    return {
      passed: false,
      issue: 'Duplicate image detected',
      matchedJobId: result.rows[0].job_id,
    };
  }

  // No duplicate found — store this hash for future comparisons
  await query(
    'INSERT INTO image_hashes (job_id, hash_value) VALUES ($1, $2)',
    [jobId, hash]
  );

  return { passed: true, issue: null, matchedJobId: null };
}
