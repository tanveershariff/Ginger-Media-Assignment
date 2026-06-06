// Results route — returns full analysis results for a completed job
import { Router } from 'express';
import { query } from '../db/index.js';

const router = Router();

/**
 * GET /api/results/:jobId
 *
 * Returns the full processing results for a job.
 * - If the job is still processing: returns a "not complete" message
 * - If the job failed: returns the error message
 * - If completed: returns the full results JSON
 */
router.get('/:jobId', async (req, res) => {
  try {
    const { jobId } = req.params;

    // Basic UUID format validation
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(jobId)) {
      return res.status(400).json({ error: 'Invalid job ID format.' });
    }

    const result = await query(
      'SELECT id, status, results, error_message, created_at, updated_at FROM jobs WHERE id = $1',
      [jobId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Job not found.' });
    }

    const job = result.rows[0];

    // Job is still in progress
    if (job.status === 'pending' || job.status === 'processing') {
      return res.json({
        jobId: job.id,
        status: job.status,
        message: 'Processing not complete',
      });
    }

    // Job failed
    if (job.status === 'failed') {
      return res.json({
        jobId: job.id,
        status: 'failed',
        error: job.error_message,
      });
    }

    // Job completed — return full results
    return res.json({
      jobId: job.id,
      status: job.status,
      results: job.results,
    });
  } catch (error) {
    console.error('[Results] Error:', error.message);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

export default router;
