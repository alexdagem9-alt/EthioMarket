const bcrypt = require('bcrypt'); const jwt = require('jsonwebtoken'); const crypto = require('crypto');
const env = require('../config/env');
const { query, withTransaction } = require('../database/query');
const ApiError = require('../utils/ApiError');
const { normalizePhone } = require('../utils/phone');

const COMMON = new Set(['password', '12345678', 'password1', 'qwerty123', '11111111', 'abc12345', 'iloveyou']);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const DUMMY_HASH = bcrypt.hashSync('dummy-password', 12);
const cookieBase = { httpOnly: true, secure: env.cookieSecure, sameSite: 'lax' };

const publicUser = (u) => ({ id: u.id, fullName: u.full_name, email: u.email, phone: u.phone, role: u.role, locale: u.preferred_locale });

async function issueTokens(res, user, familyId, req) {
  const access = jwt.sign({ sub: user.id, role: user.role }, env.jwtSecret, { expiresIn: '15m' });
  const refresh = crypto.randomBytes(48).toString('hex');
  await query(`INSERT INTO refresh_tokens(user_id, token_hash, family_id, expires_at, user_agent, ip)
               VALUES ($1,$2,$3, now() + interval '14 days', $4, $5)`,
    [user.id, sha(refresh), familyId || crypto.randomUUID(), String(req.headers['user-agent'] || '').slice(0, 200), req.ip]);
  res.cookie('em_at', access, { ...cookieBase, maxAge: 15 * 60 * 1000, path: '/' });
  res.cookie('em_rt', refresh, { ...cookieBase, maxAge: 14 * 24 * 3600 * 1000, path: '/api/auth' });
}
const clearCookies = (res) => { res.clearCookie('em_at', { ...cookieBase, path: '/' }); res.clearCookie('em_rt', { ...cookieBase, path: '/api/auth' }); };

async function register(b, res, req) {
  const fullName = String(b.fullName || '').trim();
  const email = b.email ? String(b.email).trim().toLowerCase() : null;
  const phone = b.phone ? normalizePhone(b.phone) : null;
  const errs = [];
  if (fullName.length < 2 || fullName.length > 100) errs.push({ field: 'fullName', code: 'LENGTH' });
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errs.push({ field: 'email', code: 'INVALID' });
  if (b.phone && !phone) errs.push({ field: 'phone', code: 'INVALID_PHONE' });
  if (!email && !phone) errs.push({ field: 'identifier', code: 'REQUIRED' });
  if (typeof b.password !== 'string' || b.password.length < 8 || b.password.length > 100 || COMMON.has(b.password.toLowerCase())) errs.push({ field: 'password', code: 'WEAK_PASSWORD' });
  if (errs.length) throw new ApiError(422, 'VALIDATION_FAILED', 'Validation failed', errs);
  const hash = await bcrypt.hash(b.password, 12);
  const locale = b.locale === 'am' ? 'am' : 'en';
  let user;
  try {
    // role is NEVER read from the body
    ({ rows: [user] } = await query(
      `INSERT INTO users(email, phone, password_hash, full_name, preferred_locale) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [email, phone, hash, fullName, locale]));
  } catch (e) { if (e.code === '23505') throw new ApiError(409, 'ACCOUNT_EXISTS', 'Account already exists'); throw e; }
  await issueTokens(res, user, null, req);
  return publicUser(user);
}

async function login({ identifier, password }, res, req) {
  const id = String(identifier || '').trim();
  const phone = normalizePhone(id);
  const { rows } = await query(`SELECT * FROM users WHERE ${phone ? 'phone = $1' : 'email = $1'}`, [phone || id.toLowerCase()]);
  const u = rows[0];
  // constant-time-ish path even when the user does not exist
  const ok = await bcrypt.compare(String(password || ''), u ? u.password_hash : DUMMY_HASH);
  if (!u || !ok) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Wrong email/phone or password');
  if (u.status !== 'active') throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Account suspended');
  await query('UPDATE users SET last_login_at = now() WHERE id = $1', [u.id]);
  await issueTokens(res, u, null, req);
  return publicUser(u);
}

async function refresh(req, res) {
  const token = req.cookies?.em_rt;
  if (!token) { clearCookies(res); throw new ApiError(401, 'UNAUTHENTICATED', 'Please sign in'); }
  const { user, family } = await withTransaction(async (c) => {
    const { rows } = await c.query('SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE', [sha(token)]);
    const t = rows[0];
    if (!t || t.revoked_at || new Date(t.expires_at) < new Date()) return { invalid: true };
    if (t.used_at) { // reuse detected -> revoke the whole family
      await c.query('UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [t.family_id]);
      return { reuse: true };
    }
    await c.query('UPDATE refresh_tokens SET used_at = now() WHERE id = $1', [t.id]);
    const { rows: [u] } = await c.query('SELECT * FROM users WHERE id = $1', [t.user_id]);
    return { user: u, family: t.family_id };
  });
  if (!user) { clearCookies(res); throw new ApiError(401, 'SESSION_REVOKED', 'Please sign in again'); }
  if (user.status !== 'active') { clearCookies(res); throw new ApiError(403, 'ACCOUNT_SUSPENDED', 'Account suspended'); }
  await issueTokens(res, user, family, req);
  return publicUser(user);
}

async function logout(req, res) {
  const token = req.cookies?.em_rt;
  if (token) {
    const { rows } = await query('SELECT family_id FROM refresh_tokens WHERE token_hash = $1', [sha(token)]);
    if (rows[0]) await query('UPDATE refresh_tokens SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL', [rows[0].family_id]);
  }
  clearCookies(res);
}
async function changePassword(userId, { currentPassword, newPassword }) {
  const { rows: [u] } = await query('SELECT * FROM users WHERE id = $1', [userId]);
  if (!u || !(await bcrypt.compare(String(currentPassword || ''), u.password_hash))) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Current password is wrong');
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 100 || COMMON.has(newPassword.toLowerCase())) throw new ApiError(422, 'VALIDATION_FAILED', 'Weak password', [{ field: 'newPassword', code: 'WEAK_PASSWORD' }]);
  await query('UPDATE users SET password_hash = $1 WHERE id = $2', [await bcrypt.hash(newPassword, 12), userId]);
  await query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
}
module.exports = { register, login, refresh, logout, changePassword, publicUser, issueTokens };
