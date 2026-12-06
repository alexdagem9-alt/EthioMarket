require('dotenv').config();
const { defineConfig } = require('vitest/config');
module.exports = defineConfig({ test: { globals: true, env: { NODE_ENV: 'test', JWT_ACCESS_SECRET: 'test-secret-test-secret-test-secret', TEST_DATABASE_URL: process.env.TEST_DATABASE_URL || 'postgres://em:em@localhost:5432/ethio_market_test' },
  globalSetup: ['./tests/globalSetup.js'], fileParallelism: false, testTimeout: 30000, hookTimeout: 60000 } });
