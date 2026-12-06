const router = require('express').Router();
const { query } = require('../database/query');
const { asyncHandler, paginate, meta, toId, locale } = require('../utils/helpers');
const ApiError = require('../utils/ApiError');
const catalog = require('../services/catalog');
const { optionalAuth, authenticate, authorize } = require('../middleware/auth');
const ok = (res, data, m) => res.json({ success: true, data, ...(m ? { meta: m } : {}) });

router.get('/health', asyncHandler(async (_q, res) => { await query('SELECT 1'); ok(res, { status: 'ok' }); }));
router.get('/home', optionalAuth, asyncHandler(async (req, res) => ok(res, await catalog.home(locale(req)))));
router.get('/categories', optionalAuth, asyncHandler(async (req, res) => ok(res, await catalog.categories(locale(req)))));
router.get('/products', optionalAuth, asyncHandler(async (req, res) => {
  const pg = paginate(req.query);
  const { items, total } = await catalog.listProducts(req.query, locale(req), pg);
  ok(res, items, meta(pg.page, pg.limit, total));
}));
router.get('/products/:idOrSlug', optionalAuth, asyncHandler(async (req, res) => ok(res, await catalog.productDetail(req.params.idOrSlug, locale(req), req.user))));
router.get('/products/:id/reviews', asyncHandler(async (req, res) => {
  const pg = paginate(req.query); const { items, total } = await catalog.productReviews(toId(req.params.id), pg);
  ok(res, items, meta(pg.page, pg.limit, total));
}));
router.post('/products/:id/reviews', authenticate, authorize('customer'), asyncHandler(async (req, res) => {
  await catalog.addReview(req.user.id, toId(req.params.id), { rating: req.body.rating, title: req.body.title, body: req.body.body });
  res.status(201).json({ success: true, data: { created: true } });
}));
router.get('/stores/:slug', optionalAuth, asyncHandler(async (req, res) => {
  const { rows: [s] } = await query(`SELECT slug, name, city, region, description_en, description_am, is_demo FROM stores WHERE slug = $1 AND is_active`, [req.params.slug]);
  if (!s) throw new ApiError(404, 'NOT_FOUND', 'Store not found');
  ok(res, s);
}));
router.get('/delivery/regions', asyncHandler(async (_q, res) => {
  const { rows } = await query('SELECT region, city, fee, free_delivery_threshold, eta_min_days, eta_max_days, is_available FROM delivery_zones ORDER BY region, city NULLS FIRST');
  ok(res, rows);
}));
router.post('/newsletter', asyncHandler(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) throw new ApiError(422, 'VALIDATION_FAILED', 'Invalid email', [{ field: 'email', code: 'INVALID' }]);
  await query('INSERT INTO newsletter_subscribers(email, locale) VALUES ($1,$2) ON CONFLICT DO NOTHING', [email, req.body.locale === 'am' ? 'am' : 'en']);
  res.status(201).json({ success: true, data: { subscribed: true } });
}));
router.get('/payments/providers', (_req, res) => {
  const env = require('../config/env');
  ok(res, [
    { id: 'cod', enabled: true, mode: 'live', labelEn: 'Cash on Delivery', labelAm: 'ሲደርስ በጥሬ ገንዘብ' },
    ...(!env.isProd ? [{ id: 'mock', enabled: true, mode: 'sandbox', labelEn: 'Sandbox Test Payment', labelAm: 'የሙከራ ክፍያ (ሳንድቦክስ)' }] : []),
    { id: 'telebirr', enabled: false, mode: 'unconfigured', requiresMerchantCredentials: true, labelEn: 'Telebirr (Merchant integration pending)', labelAm: 'ቴሌብር (የነጋዴ ፈቃድ ያስፈልጋል)' },
    { id: 'cbebirr', enabled: false, mode: 'unconfigured', requiresMerchantCredentials: true, labelEn: 'CBE Birr (Merchant integration pending)', labelAm: 'ሲቢኢ ብር (የነጋዴ ፈቃድ ያስፈልጋል)' },
  ]);
});
module.exports = router;
