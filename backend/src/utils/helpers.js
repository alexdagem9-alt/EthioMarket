const ApiError = require('./ApiError');
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
function paginate(q) {
  const page = Math.max(1, parseInt(q.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(q.limit, 10) || 20));
  return { page, limit, offset: (page - 1) * limit };
}
const meta = (page, limit, total) => ({ page, limit, total, totalPages: Math.ceil(total / limit) });
function toId(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  return n;
}
const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'item';
const locale = (req) => {
  const l = req.query.lang || req.user?.preferred_locale || String(req.headers['accept-language'] || '').slice(0, 2);
  return l === 'am' ? 'am' : 'en';
};
// Reads a body field only if it is a non-empty trimmed string within a limit
function str(v, { max = 200, min = 1, field = 'field' } = {}) {
  if (typeof v !== 'string') throw new ApiError(422, 'VALIDATION_FAILED', `${field} must be text`, [{ field, code: 'INVALID' }]);
  const t = v.trim();
  if (t.length < min || t.length > max) throw new ApiError(422, 'VALIDATION_FAILED', `${field} length invalid`, [{ field, code: 'LENGTH' }]);
  return t;
}
function int(v, { min = 1, max = 1e9, field = 'field' } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw new ApiError(422, 'VALIDATION_FAILED', `${field} invalid`, [{ field, code: 'INVALID' }]);
  return n;
}
function price(v, field = 'price') {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 1e8 || Math.round(n * 100) !== n * 100 && Math.abs(Math.round(n * 100) - n * 100) > 1e-6)
    throw new ApiError(422, 'VALIDATION_FAILED', `${field} invalid`, [{ field, code: 'INVALID' }]);
  return n.toFixed(2);
}
module.exports = { asyncHandler, paginate, meta, toId, slugify, locale, str, int, price };
