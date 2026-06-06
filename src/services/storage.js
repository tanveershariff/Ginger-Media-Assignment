// File storage helpers — handles saving uploaded files and reading them back
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../../uploads');

/**
 * Ensure the uploads directory exists.
 * Called once at startup so we don't have to check on every upload.
 */
export async function ensureUploadsDir() {
  await fs.mkdir(UPLOADS_DIR, { recursive: true });
}

/**
 * Get the absolute path for a stored filename.
 *
 * @param {string} storedFilename - The UUID-based filename (e.g., "abc123.jpg")
 * @returns {string} Full absolute path to the file
 */
export function getFilePath(storedFilename) {
  return path.join(UPLOADS_DIR, storedFilename);
}

/**
 * Read a file from the uploads directory as a Buffer.
 *
 * @param {string} storedFilename - The UUID-based filename
 * @returns {Promise<Buffer>} File contents
 */
export async function readFile(storedFilename) {
  const filePath = getFilePath(storedFilename);
  return fs.readFile(filePath);
}

/**
 * Check if a file exists in the uploads directory.
 *
 * @param {string} storedFilename - The UUID-based filename
 * @returns {Promise<boolean>}
 */
export async function fileExists(storedFilename) {
  try {
    await fs.access(getFilePath(storedFilename));
    return true;
  } catch {
    return false;
  }
}

export { UPLOADS_DIR };
