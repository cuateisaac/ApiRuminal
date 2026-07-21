const { Pool } = require('pg');

let pool = null;

function buildDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const user = process.env.POSTGRES_USER || 'apiruminal_user';
  const password = process.env.POSTGRES_PASSWORD || 'apiruminal_password';
  const host = process.env.POSTGRES_HOST || 'localhost';
  const port = process.env.POSTGRES_PORT || '5432';
  const database = process.env.POSTGRES_DB || 'apiruminal';

  return `postgres://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${database}`;
}

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: buildDatabaseUrl(),
      max: Number(process.env.POSTGRES_POOL_MAX || 10),
      idleTimeoutMillis: Number(process.env.POSTGRES_IDLE_TIMEOUT_MS || 30000),
      connectionTimeoutMillis: Number(process.env.POSTGRES_CONNECTION_TIMEOUT_MS || 5000)
    });
  }

  return pool;
}

function query(text, params) {
  return getPool().query(text, params);
}

async function checkDatabase() {
  const result = await query(`
    SELECT
      1 AS ok,
      current_database() AS database,
      COUNT(*)::int AS device_count
    FROM devices
  `);

  return {
    reachable: true,
    database: result.rows[0].database,
    deviceCount: result.rows[0].device_count
  };
}

async function closePool() {
  if (pool) {
    await pool.end();
    pool = null;
  }
}

module.exports = {
  checkDatabase,
  closePool,
  getPool,
  query
};
