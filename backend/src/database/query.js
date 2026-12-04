const { Pool, types } = require('pg');
const env = require('../config/env');
// Keep NUMERIC as string (we convert to integer santim in money.js, never float math)
types.setTypeParser(1700, (v) => v);
// BIGINT -> number (ids and counts stay well below 2^53)
types.setTypeParser(20, (v) => parseInt(v, 10));
const pool = new Pool({ connectionString: env.dbUrl, max: 10 });
const query = (text, params) => pool.query(text, params);
async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const out = await fn(client);
    await client.query('COMMIT');
    return out;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally { client.release(); }
}
module.exports = { pool, query, withTransaction };
