import pg from 'pg';
import 'dotenv/config';

const { Pool } = pg;

const connectionString = process.env.DATABASE_URL;

// Verify TLS certificates for remote databases (Neon/Supabase/etc. use publicly
// trusted certs). Local Postgres usually has no TLS, so skip it there or when
// explicitly disabled with PGSSL=disable.
const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(connectionString ?? '');
const ssl = isLocal || process.env.PGSSL === 'disable' ? false : { rejectUnauthorized: true };

const pool = new Pool({
  connectionString,
  ssl,
  max: 10,
  idleTimeoutMillis: 30_000,
  // Generous timeout so a suspended Neon compute has time to cold-start.
  connectionTimeoutMillis: 15_000,
});

pool.on('error', (err) => {
  console.error('Unexpected Postgres client error:', err);
});

// Errors that indicate a transient connection problem (e.g. Neon waking up),
// worth one retry. Query/constraint errors are never retried.
const TRANSIENT_CODES = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', '57P01', '08006', '08003', '08001']);
const isTransient = (err) =>
  TRANSIENT_CODES.has(err.code) || /timeout exceeded when trying to connect|Connection terminated/i.test(err.message);

export const query = async (text, params) => {
  try {
    return await pool.query(text, params);
  } catch (err) {
    if (!isTransient(err)) throw err;
    console.warn('Transient DB error, retrying once:', err.message);
    await new Promise((r) => setTimeout(r, 500));
    return pool.query(text, params);
  }
};

export const getClient = () => pool.connect();
export default pool;
