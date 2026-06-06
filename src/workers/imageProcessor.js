// Image processing worker — runs all quality checks on uploaded images asynchronously
import { query } from '../db/index.js';
import { blurDetection, brightnessCheck, dimensionCheck, duplicateCheck } from '../services/imageAnalysis.js';
import { analyzeWithGemini } from '../services/geminiAnalysis.js';

/**
 * Update a job's status in the database and log the transition.
 *
 * @param {string} jobId     - UUID of the job
 * @param {string} oldStatus - Previous status (for logging)
 * @param {string} newStatus - New status to set
 * @param {Object} [extras]  - Optional fields: { results, errorMessage }
 */
async function updateJobStatus(jobId, oldStatus, newStatus, extras = {}) {
  const { results, errorMessage } = extras;

  await query(
    `UPDATE jobs
     SET status = $1,
         results = COALESCE($2, results),
         error_message = COALESCE($3, error_message),
         updated_at = NOW()
     WHERE id = $4`,
    [newStatus, results ? JSON.stringify(results) : null, errorMessage || null, jobId]
  );

  console.log(`[${new Date().toISOString()}] Job ${jobId} status: ${oldStatus} → ${newStatus}`);
}

/**
 * Main processing function — called by BullMQ for each job in the queue.
 *
 * Runs all five checks (blur, brightness, dimensions, duplicate, AI analysis)
 * in parallel where possible, then assembles the results and updates the DB.
 *
 * @param {Object} job - BullMQ job object with data { jobId, storedFilename, imagePath }
 */
export async function processImage(job) {
  const { jobId, imagePath } = job.data;

  // Mark the job as processing
  await updateJobStatus(jobId, 'pending', 'processing');

  try {
    // Run all checks in parallel — they're independent of each other
    const [blur, brightness, dimensions, duplicate, aiAnalysis] = await Promise.all([
      blurDetection(imagePath),
      brightnessCheck(imagePath),
      dimensionCheck(imagePath),
      duplicateCheck(imagePath, jobId),
      analyzeWithGemini(imagePath),
    ]);

    // Count how many checks passed
    const checks = { blur, brightness, dimensions, duplicate, aiAnalysis };
    const checkResults = [blur, brightness, dimensions, duplicate];

    // AI analysis "passes" if it didn't return an error and quality is good/acceptable
    const aiPassed = !aiAnalysis.error && ['good', 'acceptable'].includes(aiAnalysis.overallQuality);
    checkResults.push({ passed: aiPassed });

    const passed = checkResults.filter((c) => c.passed).length;
    const failed = checkResults.length - passed;

    const results = {
      jobId,
      processedAt: new Date().toISOString(),
      checks: {
        blur,
        brightness,
        dimensions,
        duplicate,
        aiAnalysis,
      },
      summary: {
        totalChecks: 5,
        passed,
        failed,
        overallPassed: failed === 0,
      },
    };

    // Persist results and mark as completed
    await updateJobStatus(jobId, 'processing', 'completed', { results });
  } catch (error) {
    console.error(`[Worker] Job ${jobId} error:`, error.message);
    await updateJobStatus(jobId, 'processing', 'failed', { errorMessage: error.message });

    // Re-throw so BullMQ knows the job failed (triggers retry)
    throw error;
  }
}
