// Entry point — boots Express, connects to DB, starts the BullMQ worker, handles shutdown
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { testConnection } from './db/index.js';
import { createWorker } from './services/queue.js';
import { ensureUploadsDir } from './services/storage.js';
import { processImage } from './workers/imageProcessor.js';
import uploadRouter from './routes/upload.js';
import statusRouter from './routes/status.js';
import resultsRouter from './routes/results.js';
import jobsRouter from './routes/jobs.js';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

// — Middleware —
app.use(express.json());

// — Serve the dashboard UI —
app.use(express.static(path.join(__dirname, 'public')));

// — Serve the uploads folder statically —
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// — Health check endpoint —
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// — API routes —
app.use('/api/upload', uploadRouter);
app.use('/api/status', statusRouter);
app.use('/api/results', resultsRouter);
app.use('/api/jobs', jobsRouter);

// — Global error handler —
app.use((err, _req, res, _next) => {
  console.error('[Server] Unhandled error:', err.message);
  res.status(500).json({ error: 'Internal server error.' });
});

// — Boot sequence —
let worker;

async function start() {
  try {
    // 1. Ensure the uploads directory exists
    await ensureUploadsDir();
    console.log('[Boot] Uploads directory ready');

    // 2. Test database connectivity
    await testConnection();

    // 3. Start the BullMQ worker
    worker = createWorker(processImage);
    console.log('[Boot] BullMQ worker started');

    // 4. Start listening
    app.listen(PORT, () => {
      console.log(`[Boot] Server running on http://localhost:${PORT}`);
      console.log(`[Boot] Dashboard: http://localhost:${PORT}`);
      console.log(`[Boot] Health check: http://localhost:${PORT}/health`);
    });
  } catch (error) {
    console.error('[Boot] Failed to start:', error.message);
    process.exit(1);
  }
}

// — Graceful shutdown —
async function shutdown(signal) {
  console.log(`\n[Shutdown] Received ${signal}, shutting down gracefully...`);

  if (worker) {
    console.log('[Shutdown] Closing BullMQ worker...');
    await worker.close();
  }

  console.log('[Shutdown] Done. Exiting.');
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
