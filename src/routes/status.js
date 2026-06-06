// Status route — returns current processing status for a job
import { Router } from 'express';
import { query } from '../db/index.js';

const router = Router();

/**
 * GET /api/status/:jobId
 *
 * Returns the current status of a processing job.
 * Responds with 404 if the job doesn't exist.
 */
router.get('/:jobId', async (req, res) => {
  try {
    const { jobId } = req.params;

    // Basic UUID format validation to avoid unnecessary DB queries
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(jobId)) {
      return res.status(400).json({ error: 'Invalid job ID format.' });
    }

    const result = await query(
      'SELECT id, status, created_at, updated_at FROM jobs WHERE id = $1',
      [jobId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Job not found.' });
    }

    const job = result.rows[0];

    return res.json({
      jobId: job.id,
      status: job.status,
      createdAt: job.created_at,
      updatedAt: job.updated_at,
    });
  } catch (error) {
    console.error('[Status] Error:', error.message);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

export default router;
