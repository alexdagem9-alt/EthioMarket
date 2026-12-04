const rateLimit = require('express-rate-limit');
const crypto = require('crypto');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const requestId = (req, res, next) => { req.id = crypto.randomUUID(); res.setHeader('X-Request-Id', req.id); next(); };
// CSRF defence in depth: SameSite cookies + required custom header on state-changing requests
const requireCustomHeader = (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.path.startsWith('/payments/webhook/')) return next(); // provider callbacks (signature verified instead)
  if (req.headers['x-requested-with'] !== 'ethio-market') return next(new ApiError(403, 'CSRF_BLOCKED', 'Missing request header'));
  next();
};
const limiter = (opts) => env.nodeEnv === 'test' ? (_q, _s, n) => n() :
  rateLimit({ standardHeaders: true, legacyHeaders: false, handler: (_q, _s, next) => next(new ApiError(429, 'RATE_LIMITED', 'Too many requests')), ...opts });
const globalLimiter = limiter({ windowMs: 15 * 60 * 1000, limit: 600 });
const authLimiter = limiter({ windowMs: 15 * 60 * 1000, limit: 20, skipSuccessfulRequests: true });
const orderLimiter = limiter({ windowMs: 60 * 1000, limit: 10 });
const notFound = (_req, _res, next) => next(new ApiError(404, 'NOT_FOUND', 'Route not found'));
// eslint-disable-next-line no-unused-vars
const errorHandler = (err, req, res, _next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ success: false, error: { code: err.code, message: err.message, details: err.details }, requestId: req.id });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ success: false, error: { code: 'BAD_JSON', message: 'Malformed JSON' }, requestId: req.id });
  if (err.name === 'MulterError') return res.status(422).json({ success: false, error: { code: 'UPLOAD_ERROR', message: err.message }, requestId: req.id });
  if (err.code === '23505') return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Already exists' }, requestId: req.id });
  if (env.nodeEnv !== 'test') console.error(req.id, err);
  res.status(500).json({ success: false, error: { code: 'INTERNAL_ERROR', message: 'Something went wrong' }, requestId: req.id });
};
module.exports = { requestId, requireCustomHeader, globalLimiter, authLimiter, orderLimiter, notFound, errorHandler };
