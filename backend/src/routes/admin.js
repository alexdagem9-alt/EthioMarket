const router = require('express').Router();
const { query, withTransaction } = require('../database/query');
const { authenticate, authorize } = require('../middleware/auth');
const { asyncHandler, paginate, meta, toId, slugify, str, int, price } = require('../utils/helpers');
const ApiError = require('../utils/ApiError');
const orders = require('../services/orders');
const ok = (res, data, s = 200, m) => res.status(s).json({ success: true, data, ...(m ? { meta: m } : {}) });
router.use('/admin', authenticate, authorize('admin'));

const audit = (c, req, action, type, id, before, after) =>
  c.query('INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, before, after, ip) VALUES ($1,$2,$3,$4,$5,$6,$7)', [req.user.id, action, type, String(id), before || null, after || null, req.ip]);

router.get('/admin/dashboard', asyncHandler(async (_req, res) => {
  const one = async (sql) => (await query(sql)).rows[0];
  const [rev, cust, sellers, pendS, pendP, recent] = await Promise.all([
    one(`SELECT COALESCE(SUM(grand_total),0) AS revenue, COUNT(*)::int AS orders FROM orders WHERE status <> 'cancelled'`),
    one(`SELECT COUNT(*)::int AS n FROM users WHERE role = 'customer'`), one(`SELECT COUNT(*)::int AS n FROM seller_profiles WHERE status = 'approved'`),
    one(`SELECT COUNT(*)::int AS n FROM seller_profiles WHERE status = 'pending'`), one(`SELECT COUNT(*)::int AS n FROM products WHERE status = 'pending_review'`),
    query('SELECT id, order_number, status, grand_total, created_at FROM orders ORDER BY id DESC LIMIT 8'),
  ]);
  ok(res, { revenue: rev.revenue, orders: rev.orders, customers: cust.n, sellers: sellers.n, pendingSellers: pendS.n, pendingProducts: pendP.n, recentOrders: recent.rows });
}));
router.get('/admin/users', asyncHandler(async (req, res) => {
  const pg = paginate(req.query); const q = req.query.q ? `%${String(req.query.q).slice(0, 60)}%` : null;
  const role = req.query.role || null;
  const { rows } = await query(`SELECT id, full_name, email, phone, role, status, created_at, is_demo FROM users WHERE ($1::text IS NULL OR full_name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1)
    AND ($2::text IS NULL OR role = $2) ORDER BY id DESC LIMIT $3 OFFSET $4`, [q, role, pg.limit, pg.offset]);
  const { rows: [{ n }] } = await query(`SELECT COUNT(*)::int AS n FROM users WHERE ($1::text IS NULL OR full_name ILIKE $1 OR email ILIKE $1 OR phone ILIKE $1) AND ($2::text IS NULL OR role = $2)`, [q, role]);
  ok(res, rows, 200, meta(pg.page, pg.limit, n));
}));
router.post('/admin/users/:id/suspend', asyncHandler(async (req, res) => {
  const id = toId(req.params.id); const reason = str(req.body.reason, { min: 3, max: 300, field: 'reason' });
  if (id === req.user.id) throw new ApiError(409, 'CANNOT_SUSPEND_SELF', 'Cannot suspend yourself');
  await withTransaction(async (c) => {
    const r = await c.query(`UPDATE users SET status = 'suspended' WHERE id = $1 AND role <> 'admin' RETURNING id`, [id]);
    if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'User not found');
    await c.query('UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL', [id]);
    await audit(c, req, 'user.suspend', 'user', id, null, { reason });
  });
  ok(res, { suspended: true });
}));
router.post('/admin/users/:id/reactivate', asyncHandler(async (req, res) => {
  await withTransaction(async (c) => {
    const r = await c.query(`UPDATE users SET status = 'active' WHERE id = $1 RETURNING id`, [toId(req.params.id)]);
    if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'User not found'); await audit(c, req, 'user.reactivate', 'user', req.params.id);
  }); ok(res, { active: true });
}));
router.get('/admin/sellers', asyncHandler(async (req, res) => ok(res, (await query(
  `SELECT sp.id, sp.business_name, sp.business_type, sp.region, sp.city, sp.status, sp.rejection_reason, sp.created_at, u.full_name, u.email, u.phone
   FROM seller_profiles sp JOIN users u ON u.id = sp.user_id WHERE ($1::text IS NULL OR sp.status = $1) ORDER BY sp.id DESC`, [req.query.status || null])).rows)));
router.post('/admin/sellers/:id/approve', asyncHandler(async (req, res) => {
  await withTransaction(async (c) => {
    const { rows: [sp] } = await c.query(`UPDATE seller_profiles SET status = 'approved', reviewed_by = $2, reviewed_at = now(), rejection_reason = NULL WHERE id = $1 RETURNING user_id`, [toId(req.params.id), req.user.id]);
    if (!sp) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    await c.query(`UPDATE users SET role = 'seller' WHERE id = $1 AND role = 'customer'`, [sp.user_id]);
    await c.query('UPDATE stores SET is_active = true WHERE seller_profile_id = $1', [req.params.id]);
    await c.query(`INSERT INTO notifications(user_id, type) VALUES ($1,'seller_approved')`, [sp.user_id]);
    await audit(c, req, 'seller.approve', 'seller_profile', req.params.id);
  }); ok(res, { approved: true });
}));
router.post('/admin/sellers/:id/reject', asyncHandler(async (req, res) => {
  const reason = str(req.body.reason, { min: 3, max: 300, field: 'reason' });
  await withTransaction(async (c) => {
    const r = await c.query(`UPDATE seller_profiles SET status = 'rejected', reviewed_by = $2, reviewed_at = now(), rejection_reason = $3 WHERE id = $1`, [toId(req.params.id), req.user.id, reason]);
    if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found'); await audit(c, req, 'seller.reject', 'seller_profile', req.params.id, null, { reason });
  }); ok(res, { rejected: true });
}));
router.get('/admin/products', asyncHandler(async (req, res) => ok(res, (await query(
  `SELECT p.id, p.slug, p.status, p.base_price, t.name, s.name AS store FROM products p JOIN product_translations t ON t.product_id = p.id AND t.locale='en' JOIN stores s ON s.id = p.store_id
   WHERE ($1::text IS NULL OR p.status = $1) ORDER BY p.id DESC LIMIT 100`, [req.query.status || null])).rows)));
router.post('/admin/products/:id/approve', asyncHandler(async (req, res) => {
  await withTransaction(async (c) => {
    const r = await c.query(`UPDATE products SET status = 'active', rejection_reason = NULL WHERE id = $1 AND status IN ('pending_review','rejected','inactive') RETURNING id`, [toId(req.params.id)]);
    if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found'); await audit(c, req, 'product.approve', 'product', req.params.id);
  }); ok(res, { approved: true });
}));
router.post('/admin/products/:id/reject', asyncHandler(async (req, res) => {
  const reason = str(req.body.reason, { min: 3, max: 300, field: 'reason' });
  await withTransaction(async (c) => {
    const r = await c.query(`UPDATE products SET status = 'rejected', rejection_reason = $2 WHERE id = $1 RETURNING id`, [toId(req.params.id), reason]);
    if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found'); await audit(c, req, 'product.reject', 'product', req.params.id, null, { reason });
  }); ok(res, { rejected: true });
}));
const SAFE_ASSET_URL = /^((https:\/\/[^\s]{3,500})|(\/(?:images|uploads|api\/uploads)\/[^\s]{3,500}))$/;
const SAFE_LINK_URL = /^((https:\/\/[^\s]{3,500})|(\/[^\s]{0,500}))$/;
function safeUrl(v, re, field) {
  if (v === undefined || v === null || v === '') return null;
  const s = String(v).trim().slice(0, 500);
  if (!s) return null;
  if (!re.test(s)) throw new ApiError(422, 'VALIDATION_FAILED', `Invalid ${field}`, [{ field, code: 'INVALID' }]);
  return s;
}
const hasVal = (v) => v !== undefined && v !== null && v !== '';

router.get('/admin/categories', asyncHandler(async (_q, res) => ok(res, (await query(
  `SELECT c.id, c.slug, c.parent_id, c.image_url, c.is_active, c.sort_order, te.name AS name_en, ta.name AS name_am FROM categories c
   JOIN category_translations te ON te.category_id = c.id AND te.locale='en' LEFT JOIN category_translations ta ON ta.category_id = c.id AND ta.locale='am' ORDER BY c.sort_order, c.id`)).rows)));
router.post('/admin/categories', asyncHandler(async (req, res) => {
  const en = str(req.body.nameEn, { max: 80, field: 'nameEn' }); const am = String(req.body.nameAm || '').trim() ? str(req.body.nameAm, { max: 80, field: 'nameAm' }) : null;
  const img = safeUrl(req.body.imageUrl, SAFE_ASSET_URL, 'imageUrl');
  const c = await withTransaction(async (cl) => {
    const { rows: [row] } = await cl.query('INSERT INTO categories(slug, parent_id, image_url, sort_order) VALUES ($1,$2,$3,$4) RETURNING id, slug', [slugify(en), req.body.parentId ? int(req.body.parentId) : null, img, int(req.body.sortOrder ?? 0, { min: 0 })]);
    await cl.query('INSERT INTO category_translations(category_id, locale, name) VALUES ($1,$2,$3)', [row.id, 'en', en]);
    if (am) await cl.query('INSERT INTO category_translations(category_id, locale, name) VALUES ($1,$2,$3)', [row.id, 'am', am]);
    await audit(cl, req, 'category.create', 'category', row.id); return row;
  }); ok(res, c, 201);
}));
router.put('/admin/categories/:id', asyncHandler(async (req, res) => {
  const id = toId(req.params.id);
  const en = str(req.body.nameEn, { max: 80, field: 'nameEn' });
  const am = String(req.body.nameAm || '').trim() ? str(req.body.nameAm, { max: 80, field: 'nameAm' }) : null;
  const img = safeUrl(req.body.imageUrl, SAFE_ASSET_URL, 'imageUrl');
  await withTransaction(async (cl) => {
    const r = await cl.query('UPDATE categories SET image_url = COALESCE($2, image_url), sort_order = $3, is_active = $4 WHERE id = $1 RETURNING id',
      [id, img, int(req.body.sortOrder ?? 0, { min: 0 }), req.body.isActive !== false]);
    if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found');
    await cl.query(`INSERT INTO category_translations(category_id, locale, name) VALUES ($1,'en',$2) ON CONFLICT (category_id, locale) DO UPDATE SET name = $2`, [id, en]);
    if (am) await cl.query(`INSERT INTO category_translations(category_id, locale, name) VALUES ($1,'am',$2) ON CONFLICT (category_id, locale) DO UPDATE SET name = $2`, [id, am]);
    await audit(cl, req, 'category.update', 'category', id);
  });
  ok(res, { updated: true });
}));
router.delete('/admin/categories/:id', asyncHandler(async (req, res) => {
  const id = toId(req.params.id);
  const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM products WHERE category_id = $1', [id]);
  if (n) throw new ApiError(409, 'CATEGORY_HAS_PRODUCTS', 'Category has products');
  const r = await query('DELETE FROM categories WHERE id = $1', [id]); if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  ok(res, { deleted: true });
}));
router.get('/admin/orders', asyncHandler(async (req, res) => {
  const pg = paginate(req.query); const st = req.query.status || null;
  const { rows } = await query(`SELECT o.id, o.order_number, o.status, o.grand_total, o.payment_method, o.created_at, o.customer_name, (SELECT status FROM payments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS payment_status
    FROM orders o WHERE ($1::text IS NULL OR o.status = $1) ORDER BY o.id DESC LIMIT $2 OFFSET $3`, [st, pg.limit, pg.offset]);
  const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM orders WHERE ($1::text IS NULL OR status = $1)', [st]);
  ok(res, rows, 200, meta(pg.page, pg.limit, n));
}));
router.get('/admin/orders/:id', asyncHandler(async (req, res) => {
  const { rows: [o] } = await query('SELECT * FROM orders WHERE id = $1', [toId(req.params.id)]);
  if (!o) throw new ApiError(404, 'NOT_FOUND', 'Not found'); ok(res, await orders.hydrate(o));
}));
router.post('/admin/seller-orders/:id/status', asyncHandler(async (req, res) => {
  await orders.changeStatus(toId(req.params.id), String(req.body.status), req.user, req.body.note || null, null);
  await query('INSERT INTO audit_logs(actor_user_id, action, entity_type, entity_id, after) VALUES ($1,$2,$3,$4,$5)', [req.user.id, 'seller_order.status', 'seller_order', req.params.id, { status: req.body.status }]);
  ok(res, { updated: true });
}));
router.get('/admin/delivery-zones', asyncHandler(async (_q, res) => ok(res, (await query('SELECT * FROM delivery_zones ORDER BY region, city NULLS FIRST')).rows)));
router.post('/admin/delivery-zones', asyncHandler(async (req, res) => {
  const b = req.body;
  const { rows: [z] } = await query(`INSERT INTO delivery_zones(region, city, fee, free_delivery_threshold, eta_min_days, eta_max_days, is_available) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [str(b.region, { max: 60, field: 'region' }), b.city ? String(b.city).trim().slice(0, 60) || null : null, price(b.fee, 'fee'), hasVal(b.freeDeliveryThreshold) ? price(b.freeDeliveryThreshold, 'freeDeliveryThreshold') : null, int(b.etaMinDays ?? 1, { field: 'etaMinDays' }), int(b.etaMaxDays ?? 3, { field: 'etaMaxDays' }), b.isAvailable !== false]);
  ok(res, z, 201);
}));
router.put('/admin/delivery-zones/:id', asyncHandler(async (req, res) => {
  const b = req.body;
  const { rows: [z] } = await query(`UPDATE delivery_zones SET fee = $2, free_delivery_threshold = $3, eta_min_days = $4, eta_max_days = $5, is_available = $6 WHERE id = $1 RETURNING *`,
    [toId(req.params.id), price(b.fee, 'fee'), hasVal(b.freeDeliveryThreshold) ? price(b.freeDeliveryThreshold, 'freeDeliveryThreshold') : null, int(b.etaMinDays ?? 1, { field: 'etaMinDays' }), int(b.etaMaxDays ?? 3, { field: 'etaMaxDays' }), b.isAvailable !== false]);
  if (!z) throw new ApiError(404, 'NOT_FOUND', 'Not found'); ok(res, z);
}));
router.get('/admin/coupons', asyncHandler(async (_q, res) => ok(res, (await query('SELECT * FROM coupons ORDER BY id DESC')).rows)));
router.post('/admin/coupons', asyncHandler(async (req, res) => {
  const b = req.body; if (!['percent', 'fixed', 'free_delivery'].includes(b.type)) throw new ApiError(422, 'VALIDATION_FAILED', 'Bad type');
  const val = price(b.value ?? 0, 'value');
  if (b.type === 'percent' && (Number(val) < 1 || Number(val) > 100)) {
    throw new ApiError(422, 'VALIDATION_FAILED', 'Percent value must be between 1 and 100', [{ field: 'value', code: 'INVALID' }]);
  }
  const { rows: [c] } = await query(`INSERT INTO coupons(code, type, value, min_order_total, max_discount, usage_limit, per_user_limit, ends_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [str(b.code, { max: 30, field: 'code' }), b.type, val, price(b.minOrderTotal ?? 0, 'minOrderTotal'), hasVal(b.maxDiscount) ? price(b.maxDiscount, 'maxDiscount') : null, hasVal(b.usageLimit) ? int(b.usageLimit, { field: 'usageLimit' }) : null, int(b.perUserLimit ?? 1, { field: 'perUserLimit' }), b.endsAt || null]);
  ok(res, c, 201);
}));
router.put('/admin/coupons/:id', asyncHandler(async (req, res) => { const r = await query('UPDATE coupons SET is_active = $2 WHERE id = $1 RETURNING *', [toId(req.params.id), !!req.body.isActive]); if (!r.rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Not found'); ok(res, r.rows[0]); }));
router.get('/admin/reviews', asyncHandler(async (req, res) => ok(res, (await query(
  `SELECT r.id, r.rating, r.title, r.body, r.status, r.is_demo, r.created_at, r.product_id, t.name AS product_name, p.slug AS product_slug, u.full_name AS author
   FROM reviews r JOIN products p ON p.id = r.product_id JOIN product_translations t ON t.product_id = p.id AND t.locale = 'en' JOIN users u ON u.id = r.user_id
   WHERE ($1::text IS NULL OR r.status = $1) ORDER BY r.id DESC LIMIT 100`, [req.query.status || null])).rows)));
router.put('/admin/reviews/:id', asyncHandler(async (req, res) => {
  await withTransaction(async (c) => {
    const { rows: [r] } = await c.query('UPDATE reviews SET status = $2 WHERE id = $1 RETURNING product_id', [toId(req.params.id), req.body.status === 'hidden' ? 'hidden' : 'visible']);
    if (!r) throw new ApiError(404, 'NOT_FOUND', 'Not found'); await require('../services/catalog').refreshRating(c, r.product_id); await audit(c, req, 'review.moderate', 'review', req.params.id, null, { status: req.body.status });
  }); ok(res, { updated: true });
}));
router.get('/admin/banners', asyncHandler(async (_q, res) => ok(res, (await query('SELECT * FROM banners ORDER BY sort_order, id')).rows)));
router.post('/admin/banners', asyncHandler(async (req, res) => {
  const b = req.body;
  const img = safeUrl(b.imageUrl, SAFE_ASSET_URL, 'imageUrl');
  const link = safeUrl(b.linkUrl, SAFE_LINK_URL, 'linkUrl') || '/products';
  const { rows: [row] } = await query(
    `INSERT INTO banners(placement, title_en, title_am, subtitle_en, subtitle_am, image_url, link_url, sort_order, is_active)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *`,
    [b.placement === 'top' ? 'top' : 'home', str(b.titleEn, { max: 140, field: 'titleEn' }), b.titleAm || null, b.subtitleEn || null, b.subtitleAm || null, img, link, int(b.sortOrder ?? 0, { min: 0 }), b.isActive !== false]);
  ok(res, row, 201);
}));
router.put('/admin/banners/:id', asyncHandler(async (req, res) => {
  const b = req.body;
  const img = safeUrl(b.imageUrl, SAFE_ASSET_URL, 'imageUrl');
  const link = safeUrl(b.linkUrl, SAFE_LINK_URL, 'linkUrl') || '/products';
  const { rows: [row] } = await query(
    `UPDATE banners SET title_en = $2, title_am = $3, subtitle_en = $4, subtitle_am = $5, image_url = $6, link_url = $7, is_active = $8 WHERE id = $1 RETURNING *`,
    [toId(req.params.id), str(b.titleEn, { max: 140, field: 'titleEn' }), b.titleAm || null, b.subtitleEn || null, b.subtitleAm || null, img, link, b.isActive !== false]);
  if (!row) throw new ApiError(404, 'NOT_FOUND', 'Not found'); ok(res, row);
}));
router.delete('/admin/banners/:id', asyncHandler(async (req, res) => {
  const r = await query('DELETE FROM banners WHERE id = $1', [toId(req.params.id)]);
  if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found'); ok(res, { deleted: true });
}));
router.get('/admin/reports/revenue', asyncHandler(async (req, res) => ok(res, (await query(
  `SELECT to_char(date_trunc('day', created_at),'YYYY-MM-DD') AS day, SUM(grand_total) AS revenue, COUNT(*)::int AS orders FROM orders WHERE status <> 'cancelled'
   AND created_at >= COALESCE($1::timestamptz, now() - interval '30 days') AND created_at <= COALESCE($2::timestamptz, now()) GROUP BY 1 ORDER BY 1`, [req.query.from || null, req.query.to || null])).rows)));
const SETTING_KEYS = ['product_moderation_enabled', 'tax_rate', 'min_order_total', 'site_announcement'];
function validateSetting(k, v) {
  if (k === 'product_moderation_enabled') {
    if (typeof v !== 'boolean') throw new ApiError(422, 'VALIDATION_FAILED', 'Invalid moderation setting', [{ field: k, code: 'INVALID' }]);
    return v;
  }
  if (k === 'tax_rate') {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 1) throw new ApiError(422, 'VALIDATION_FAILED', 'Tax rate must be between 0 and 1', [{ field: k, code: 'INVALID' }]);
    return n;
  }
  if (k === 'min_order_total') {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0 || n > 1e8) throw new ApiError(422, 'VALIDATION_FAILED', 'Minimum order total invalid', [{ field: k, code: 'INVALID' }]);
    return n;
  }
  if (v === null) return null;
  if (typeof v !== 'string') throw new ApiError(422, 'VALIDATION_FAILED', 'Announcement must be text', [{ field: k, code: 'INVALID' }]);
  return v.trim().slice(0, 300);
}
router.get('/admin/settings', asyncHandler(async (_q, res) => { const { rows } = await query('SELECT key, value FROM platform_settings'); ok(res, Object.fromEntries(rows.map((r) => [r.key, r.value]))); }));
router.put('/admin/settings', asyncHandler(async (req, res) => {
  const updates = [];
  for (const k of SETTING_KEYS) {
    if (k in req.body && req.body[k] !== undefined) updates.push([k, validateSetting(k, req.body[k])]);
  }
  await withTransaction(async (c) => {
    for (const [k, val] of updates) {
      await c.query(`INSERT INTO platform_settings(key, value, updated_by) VALUES ($1,$2,$3) ON CONFLICT (key) DO UPDATE SET value = $2, updated_by = $3, updated_at = now()`, [k, JSON.stringify(val), req.user.id]);
      await audit(c, req, 'settings.update', 'setting', k, null, { value: val });
    }
  }); ok(res, { saved: true });
}));
router.get('/admin/audit-logs', asyncHandler(async (_q, res) => ok(res, (await query('SELECT id, actor_user_id, action, entity_type, entity_id, after, created_at FROM audit_logs ORDER BY id DESC LIMIT 100')).rows)));
module.exports = router;
