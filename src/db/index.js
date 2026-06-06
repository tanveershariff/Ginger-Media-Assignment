// PostgreSQL connection pool — single shared pool for the entire app
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

// Log connection errors instead of crashing
pool.on('error', (err) => {
  console.error('[DB] Unexpected pool error:', err.message);
});

/**
 * Run a query against the pool.
 * Wraps pool.query so callers don't need to import pg directly.
 */
export const query = (text, params) => pool.query(text, params);

/**
 * Verify the database connection is alive.
 * Throws if the connection fails.
 */
export const testConnection = async () => {
  const client = await pool.connect();
  try {
    await client.query('SELECT NOW()');
    console.log('[DB] Connected to PostgreSQL');
  } finally {
    client.release();
  }
};

export default pool;
