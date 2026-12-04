require('dotenv').config();
const isTest = process.env.NODE_ENV === 'test';
const required = ['JWT_ACCESS_SECRET'];
for (const k of required) {
  if (!process.env[k] || process.env[k].length < 16) throw new Error(`Missing or weak env var: ${k}`);
}
const dbUrl = isTest ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;
if (!dbUrl) throw new Error('DATABASE_URL (or TEST_DATABASE_URL in tests) is required');
module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  port: Number(process.env.PORT) || 4000,
  dbUrl,
  jwtSecret: process.env.JWT_ACCESS_SECRET,
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  cookieSecure: process.env.COOKIE_SECURE === 'true' || process.env.NODE_ENV === 'production',
  mockPaymentSecret: process.env.MOCK_PAYMENT_SECRET || 'dev-only-secret',
};
