// Upload route — handles multipart image uploads and enqueues processing jobs
import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { query } from '../db/index.js';
import { imageQueue } from '../services/queue.js';
import { UPLOADS_DIR } from '../services/storage.js';
import { ALLOWED_MIME_TYPES, MAX_FILE_SIZE } from '../utils/validators.js';

const router = Router();

// Configure multer for disk storage with UUID-based filenames
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    const storedName = `${uuidv4()}${ext}`;
    cb(null, storedName);
  },
});

// File filter — only accept jpg, jpeg, png, webp
const fileFilter = (_req, file, cb) => {
  if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error(`Invalid file type. Allowed: ${ALLOWED_MIME_TYPES.join(', ')}`), false);
  }
};

const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: MAX_FILE_SIZE },
});

/**
 * POST /api/upload
 *
 * Accepts a single image file under the "image" field.
 * Creates a job record in PostgreSQL and pushes it onto the BullMQ queue.
 */
router.post('/', (req, res, next) => {
  // Wrap multer in a custom error handler so we can return clean JSON errors
  upload.single('image')(req, res, async (err) => {
    try {
      if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
          return res.status(400).json({ success: false, error: 'File too large. Maximum size is 10MB.' });
        }
        return res.status(400).json({ success: false, error: err.message });
      }

      if (err) {
        return res.status(400).json({ success: false, error: err.message });
      }

      if (!req.file) {
        return res.status(400).json({ success: false, error: 'No image file provided. Use field name "image".' });
      }

      const { originalname, filename, path: filePath } = req.file;

      // Insert job record into the database
      const result = await query(
        `INSERT INTO jobs (original_filename, stored_filename, image_path, status)
         VALUES ($1, $2, $3, 'pending')
         RETURNING id, created_at`,
        [originalname, filename, filePath]
      );

      const job = result.rows[0];
      const jobId = job.id;

      console.log(`[${new Date().toISOString()}] Job ${jobId} status: created → pending`);

      // Push to the processing queue
      await imageQueue.add('process-image', {
        jobId,
        storedFilename: filename,
        imagePath: filePath,
      });

      return res.status(201).json({
        success: true,
        jobId,
        message: 'Image uploaded. Processing started.',
      });
    } catch (error) {
      console.error('[Upload] Error:', error.message);
      return res.status(500).json({ success: false, error: 'Internal server error during upload.' });
    }
  });
});

export default router;
