const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { query } = require('../database/query');
const ApiError = require('../utils/ApiError');

async function loadUser(req) {
  const token = req.cookies?.em_at;
  if (!token) return null;
  let payload;
  try { payload = jwt.verify(token, env.jwtSecret); }
  catch (e) { throw new ApiError(401, e.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'UNAUTHENTICATED', 'Please sign in'); }
  const { rows } = await query('SELECT id, email, phone, full_name, role, status, preferred_locale FROM users WHERE id = $1', [payload.sub]);
  const u = rows[0];
  if (!u) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in');
  if (u.status !== 'active') throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Account suspended');
  return u;
}
// Attaches req.user if a valid session exists; never fails when anonymous
const optionalAuth = async (req, _res, next) => { try { req.user = await loadUser(req); next(); } catch (e) { if (e.code === 'TOKEN_EXPIRED') return next(e); req.user = null; next(); } };
const authenticate = async (req, _res, next) => {
  try { const u = await loadUser(req); if (!u) throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in'); req.user = u; next(); } catch (e) { next(e); }
};
const authorize = (...roles) => (req, _res, next) =>
  roles.includes(req.user?.role) ? next() : next(new ApiError(403, 'FORBIDDEN', 'You do not have access'));
// Approved seller with an active store; attaches req.store
const requireApprovedSeller = async (req, _res, next) => {
  try {
    const { rows } = await query(
      `SELECT st.id, st.name, st.slug, sp.status AS seller_status FROM seller_profiles sp
       JOIN stores st ON st.seller_profile_id = sp.id WHERE sp.user_id = $1`, [req.user.id]);
    const s = rows[0];
    if (!s || s.seller_status !== 'approved') throw new ApiError(403, 'SELLER_NOT_APPROVED', 'Seller account not approved');
    req.store = s; next();
  } catch (e) { next(e); }
};
module.exports = { authenticate, optionalAuth, authorize, requireApprovedSeller };
