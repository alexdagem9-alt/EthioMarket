process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-secret-test-secret-test-secret';
process.env.TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgres://em:em@localhost:5432/ethio_market_test';
module.exports = async () => {
  const dbName = new URL(process.env.TEST_DATABASE_URL).pathname.replace(/^\//, '');
  if (!dbName.includes('test') || process.env.TEST_DATABASE_URL === process.env.DATABASE_URL) {
    throw new Error(`Refusing to wipe non-test database: ${dbName}`);
  }
  const { pool } = require('../src/database/query');
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public; CREATE EXTENSION IF NOT EXISTS pg_trgm; CREATE EXTENSION IF NOT EXISTS citext;');
  await require('../src/database/seed')();
  await pool.end();
};
