// Runs schema.sql against the database to create tables
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const { Pool } = pg;

async function initDb() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
  });

  try {
    const schemaPath = path.resolve(__dirname, '../src/db/schema.sql');
    const schema = fs.readFileSync(schemaPath, 'utf-8');

    console.log('Running schema.sql...');
    await pool.query(schema);
    console.log('✓ Tables created successfully.');
  } catch (error) {
    console.error('✗ Failed to initialize database:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

initDb();
