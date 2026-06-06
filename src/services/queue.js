// BullMQ queue and worker setup — manages the async image processing pipeline
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import dotenv from 'dotenv';

dotenv.config();

// Shared Redis connection config — BullMQ needs separate connections for queue and worker
const redisConfig = {
  host: new URL(process.env.REDIS_URL || 'redis://localhost:6379').hostname,
  port: parseInt(new URL(process.env.REDIS_URL || 'redis://localhost:6379').port) || 6379,
  maxRetriesPerRequest: null, // Required by BullMQ
};

const QUEUE_NAME = 'image-processing';

/**
 * Create the image processing queue.
 * This is used by the upload route to enqueue jobs.
 */
export const imageQueue = new Queue(QUEUE_NAME, {
  connection: redisConfig,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 2000, // Start with 2s, then 4s, then 8s
    },
    removeOnComplete: { count: 100 }, // Keep last 100 completed jobs in Redis
    removeOnFail: { count: 50 },
  },
});

/**
 * Create a BullMQ worker that processes jobs from the queue.
 *
 * @param {Function} processorFn - Async function(job) that handles each job
 * @returns {Worker} The worker instance (for graceful shutdown)
 */
export function createWorker(processorFn) {
  const worker = new Worker(QUEUE_NAME, processorFn, {
    connection: redisConfig,
    concurrency: 2, // Process up to 2 images at once
  });

  worker.on('completed', (job) => {
    console.log(`[${new Date().toISOString()}] Queue: Job ${job.id} completed`);
  });

  worker.on('failed', (job, err) => {
    console.error(`[${new Date().toISOString()}] Queue: Job ${job?.id} failed — ${err.message}`);
  });

  worker.on('error', (err) => {
    console.error('[Queue] Worker error:', err.message);
  });

  return worker;
}

export default imageQueue;
