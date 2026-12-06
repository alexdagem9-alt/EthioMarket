const router = require('express').Router();
const { query } = require('../database/query');
const auth = require('../services/auth');
const { authenticate } = require('../middleware/auth');
const { authLimiter } = require('../middleware/common');
const { asyncHandler, toId } = require('../utils/helpers');
const ApiError = require('../utils/ApiError');
const { normalizePhone } = require('../utils/phone');
const ok = (res, data, s = 200) => res.status(s).json({ success: true, data });

router.post('/auth/register', authLimiter, asyncHandler(async (req, res) => ok(res, await auth.register(req.body, res, req), 201)));
router.post('/auth/login', authLimiter, asyncHandler(async (req, res) => ok(res, await auth.login(req.body, res, req))));
router.post('/auth/refresh', asyncHandler(async (req, res) => ok(res, await auth.refresh(req, res))));
router.post('/auth/logout', asyncHandler(async (req, res) => { await auth.logout(req, res); ok(res, { loggedOut: true }); }));
router.get('/auth/me', authenticate, asyncHandler(async (req, res) => {
  const { rows: [sp] } = await query('SELECT status, rejection_reason FROM seller_profiles WHERE user_id = $1', [req.user.id]);
  ok(res, { ...auth.publicUser(req.user), seller: sp ? { status: sp.status, rejectionReason: sp.rejection_reason } : null });
}));
router.post('/auth/change-password', authenticate, asyncHandler(async (req, res) => { await auth.changePassword(req.user.id, req.body); ok(res, { changed: true }); }));

router.patch('/users/me', authenticate, asyncHandler(async (req, res) => {
  const b = req.body; const sets = []; const vals = [];
  if (b.fullName !== undefined) { if (typeof b.fullName !== 'string' || b.fullName.trim().length < 2) throw new ApiError(422, 'VALIDATION_FAILED', 'Name invalid'); vals.push(b.fullName.trim().slice(0, 100)); sets.push(`full_name = $${vals.length}`); }
  if (b.phone !== undefined) { const p = normalizePhone(b.phone); if (!p) throw new ApiError(422, 'VALIDATION_FAILED', 'Phone invalid', [{ field: 'phone', code: 'INVALID_PHONE' }]); vals.push(p); sets.push(`phone = $${vals.length}`); }
  if (b.locale !== undefined) { vals.push(b.locale === 'am' ? 'am' : 'en'); sets.push(`preferred_locale = $${vals.length}`); }
  if (!sets.length) return ok(res, auth.publicUser(req.user));
  vals.push(req.user.id);
  const { rows: [u] } = await query(`UPDATE users SET ${sets.join(', ')} WHERE id = $${vals.length} RETURNING *`, vals);
  ok(res, auth.publicUser(u));
}));
const ADDR = 'id, label, full_name, phone, region, city, sub_city, address_line, instructions, is_default';
function addrBody(b) {
  const phone = normalizePhone(b.phone);
  if (!b.fullName || !phone || !b.region || !b.city || !b.addressLine) throw new ApiError(422, 'VALIDATION_FAILED', 'Address incomplete', [{ field: 'address', code: 'INCOMPLETE' }]);
  const t = (v, n) => (v ? String(v).trim().slice(0, n) : null);
  return [t(b.label, 40), t(b.fullName, 100), phone, t(b.region, 60), t(b.city, 60), t(b.subCity, 60), t(b.addressLine, 200), t(b.instructions, 300)];
}
router.get('/users/me/addresses', authenticate, asyncHandler(async (req, res) => ok(res, (await query(`SELECT ${ADDR} FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, id`, [req.user.id])).rows)));
router.post('/users/me/addresses', authenticate, asyncHandler(async (req, res) => {
  const v = addrBody(req.body);
  const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM addresses WHERE user_id = $1', [req.user.id]);
  const { rows: [a] } = await query(`INSERT INTO addresses(user_id, label, full_name, phone, region, city, sub_city, address_line, instructions, is_default) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${ADDR}`, [req.user.id, ...v, n === 0]);
  ok(res, a, 201);
}));
router.put('/users/me/addresses/:id', authenticate, asyncHandler(async (req, res) => {
  const v = addrBody(req.body);
  const { rows: [a] } = await query(`UPDATE addresses SET label=$3, full_name=$4, phone=$5, region=$6, city=$7, sub_city=$8, address_line=$9, instructions=$10 WHERE id=$1 AND user_id=$2 RETURNING ${ADDR}`, [toId(req.params.id), req.user.id, ...v]);
  if (!a) throw new ApiError(404, 'NOT_FOUND', 'Not found'); ok(res, a);
}));
router.delete('/users/me/addresses/:id', authenticate, asyncHandler(async (req, res) => {
  const r = await query('DELETE FROM addresses WHERE id = $1 AND user_id = $2', [toId(req.params.id), req.user.id]);
  if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found'); ok(res, { deleted: true });
}));
router.post('/users/me/addresses/:id/default', authenticate, asyncHandler(async (req, res) => {
  const id = toId(req.params.id);
  const { withTransaction } = require('../database/query');
  await withTransaction(async (c) => {
    const { rows } = await c.query('SELECT id FROM addresses WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    if (!rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    await c.query('UPDATE addresses SET is_default = false WHERE user_id = $1', [req.user.id]);
    await c.query('UPDATE addresses SET is_default = true WHERE id = $1', [id]);
  });
  ok(res, { default: id });
}));
router.get('/notifications', authenticate, asyncHandler(async (req, res) => ok(res, (await query('SELECT id, type, payload, read_at, created_at FROM notifications WHERE user_id = $1 ORDER BY id DESC LIMIT 30', [req.user.id])).rows)));
router.post('/notifications/:id/read', authenticate, asyncHandler(async (req, res) => { await query('UPDATE notifications SET read_at = now() WHERE id = $1 AND user_id = $2', [toId(req.params.id), req.user.id]); ok(res, { read: true }); }));
module.exports = router;
