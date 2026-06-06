// Jobs route — lists all processing jobs for the dashboard
import { Router } from 'express';
import { query } from '../db/index.js';

const router = Router();

/**
 * GET /api/jobs
 *
 * Returns all jobs ordered by creation date (newest first).
 * Used by the dashboard UI to display the job list.
 */
router.get('/', async (_req, res) => {
  try {
    const result = await query(
      `SELECT id, original_filename, status, error_message, results, created_at, updated_at
       FROM jobs
       ORDER BY created_at DESC
       LIMIT 50`
    );

    return res.json({ jobs: result.rows });
  } catch (error) {
    console.error('[Jobs] Error:', error.message);
    return res.status(500).json({ error: 'Internal server error.' });
  }
});

export default router;
