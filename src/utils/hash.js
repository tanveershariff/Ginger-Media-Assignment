// Perceptual hash generation using Sharp — produces a simple pHash for duplicate detection
import sharp from 'sharp';

/**
 * Generate a perceptual hash for an image.
 *
 * Resizes the image to 8×8 grayscale, computes the mean pixel value,
 * then builds a 64-bit binary string where each bit is 1 if the pixel
 * is above the mean and 0 otherwise.
 *
 * This isn't as robust as dHash or DCT-based hashing, but it's fast,
 * dependency-free, and good enough for exact/near-exact duplicate detection.
 *
 * @param {string} imagePath - Absolute path to the image file
 * @returns {Promise<string>} 64-character binary string hash
 */
export async function generateHash(imagePath) {
  const { data } = await sharp(imagePath)
    .resize(8, 8, { fit: 'fill' })
    .grayscale()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Calculate the mean pixel value across all 64 pixels
  const pixels = Array.from(data);
  const mean = pixels.reduce((sum, val) => sum + val, 0) / pixels.length;

  // Build binary hash: 1 if pixel >= mean, 0 otherwise
  const hash = pixels.map((px) => (px >= mean ? '1' : '0')).join('');

  return hash;
}
