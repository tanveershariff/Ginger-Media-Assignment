// Inserts a test job record directly into the database for dev/testing
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

async function seed() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    const result = await pool.query(
      `INSERT INTO jobs (original_filename, stored_filename, image_path, status, results)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, status, created_at`,
      [
        'test-vehicle.jpg',
        'seed-test-image.jpg',
        '/app/uploads/seed-test-image.jpg',
        'completed',
        JSON.stringify({
          jobId: '00000000-0000-0000-0000-000000000000',
          processedAt: new Date().toISOString(),
          checks: {
            blur: { passed: true, score: 245.6, issue: null },
            brightness: { passed: true, brightness: 128, issue: null },
            dimensions: { passed: true, width: 1920, height: 1080, issue: null },
            duplicate: { passed: true, issue: null, matchedJobId: null },
            aiAnalysis: {
              isScreenshot: false,
              isPhotoOfPhoto: false,
              isTampered: false,
              numberPlate: { detected: true, text: 'MH12AB1234', isValidIndianFormat: true },
              overallQuality: 'good',
              issues: [],
              confidence: 0.95,
            },
          },
          summary: {
            totalChecks: 5,
            passed: 5,
            failed: 0,
            overallPassed: true,
          },
        }),
      ]
    );

    const job = result.rows[0];
    console.log(`✓ Seed job created:  id=${job.id}  status=${job.status}  created_at=${job.created_at}`);
  } catch (error) {
    console.error('✗ Seed failed:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

seed();
