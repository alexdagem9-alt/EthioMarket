const router = require('express').Router();
const { query, withTransaction } = require('../database/query');
const { authenticate, authorize } = require('../middleware/auth');
const { orderLimiter } = require('../middleware/common');
const { asyncHandler, paginate, meta, toId, locale, int, str } = require('../utils/helpers');
const ApiError = require('../utils/ApiError');
const cart = require('../services/cart'); const orders = require('../services/orders'); const pricing = require('../services/pricing');
const env = require('../config/env');
const { toSantim, fromSantim } = require('../utils/money');
const ok = (res, data, s = 200, m) => res.status(s).json({ success: true, data, ...(m ? { meta: m } : {}) });
const customer = [authenticate, authorize('customer')];

router.get('/cart', ...customer, asyncHandler(async (req, res) => ok(res, await cart.getCart(req.user.id, locale(req)))));
router.post('/cart/items', ...customer, asyncHandler(async (req, res) => { await cart.addItem(req.user.id, int(req.body.variantId, { field: 'variantId' }), int(req.body.quantity ?? 1, { max: 99, field: 'quantity' })); ok(res, await cart.getCart(req.user.id, locale(req)), 201); }));
router.put('/cart/items/:id', ...customer, asyncHandler(async (req, res) => { await cart.setQty(req.user.id, toId(req.params.id), int(req.body.quantity, { max: 99, field: 'quantity' })); ok(res, await cart.getCart(req.user.id, locale(req))); }));
router.delete('/cart/items/:id', ...customer, asyncHandler(async (req, res) => { await cart.removeItem(req.user.id, toId(req.params.id)); ok(res, await cart.getCart(req.user.id, locale(req))); }));
router.post('/cart/merge', ...customer, asyncHandler(async (req, res) => {
  const items = Array.isArray(req.body.items) ? req.body.items.slice(0, 50) : [];
  for (const i of items) { try { await cart.addItem(req.user.id, int(i.variantId), int(i.quantity, { max: 99 })); } catch (e) { if (!(e instanceof ApiError)) throw e; } }
  ok(res, await cart.getCart(req.user.id, locale(req)));
}));

router.post('/coupons/validate', ...customer, asyncHandler(async (req, res) => {
  const lines = await cart.loadLines({ query }, req.user.id, 'en');
  const sub = lines.filter((l) => l.available).reduce((s, l) => s + l.line_total_santim, 0);
  let fee = 0;
  if (req.body.region) {
    try {
      const z = await pricing.resolveZone({ query }, String(req.body.region), req.body.city ? String(req.body.city) : '');
      fee = (z.free_delivery_threshold !== null && sub >= toSantim(z.free_delivery_threshold)) ? 0 : toSantim(z.fee);
    } catch (e) { if (!(e instanceof ApiError)) throw e; }
  }
  const { discount, coupon } = await withTransaction((c) => pricing.applyCoupon(c, String(req.body.code || '').trim(), req.user.id, sub, fee, false));
  ok(res, { code: coupon.code, type: coupon.type, discount: fromSantim(discount), maxDiscount: coupon.max_discount });
}));
router.get('/delivery/quote', ...customer, asyncHandler(async (req, res) => {
  const { rows: [a] } = await query('SELECT region, city FROM addresses WHERE id = $1 AND user_id = $2', [toId(req.query.addressId), req.user.id]);
  if (!a) throw new ApiError(404, 'NOT_FOUND', 'Address not found');
  const lines = await cart.loadLines({ query }, req.user.id, 'en');
  const sub = lines.filter((l) => l.available).reduce((s, l) => s + l.line_total_santim, 0);
  const z = await pricing.resolveZone({ query }, a.region, a.city);
  const free = z.free_delivery_threshold !== null && sub >= toSantim(z.free_delivery_threshold);
  ok(res, { fee: free ? '0.00' : z.fee, etaMinDays: z.eta_min_days, etaMaxDays: z.eta_max_days, freeDeliveryThreshold: z.free_delivery_threshold });
}));

router.get('/wishlist', ...customer, asyncHandler(async (req, res) => {
  const lang = locale(req);
  const { rows } = await query(
    `SELECT p.id, p.slug, COALESCE(t.name, te.name) AS name, p.base_price AS price,
       (SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY is_primary DESC LIMIT 1) AS image_url
     FROM wishlists w JOIN wishlist_items wi ON wi.wishlist_id = w.id JOIN products p ON p.id = wi.product_id AND p.status = 'active'
     JOIN product_translations te ON te.product_id = p.id AND te.locale = 'en' LEFT JOIN product_translations t ON t.product_id = p.id AND t.locale = $2
     WHERE w.user_id = $1 ORDER BY wi.id DESC`, [req.user.id, lang]);
  ok(res, rows);
}));
router.post('/wishlist', ...customer, asyncHandler(async (req, res) => {
  const pid = int(req.body.productId, { field: 'productId' });
  const { rows } = await query("SELECT id FROM products WHERE id = $1 AND status = 'active'", [pid]);
  if (!rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Product not found');
  const { rows: [w] } = await query('INSERT INTO wishlists(user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING id', [req.user.id]);
  await query('INSERT INTO wishlist_items(wishlist_id, product_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [w.id, pid]);
  ok(res, { added: pid }, 201);
}));
router.delete('/wishlist/:productId', ...customer, asyncHandler(async (req, res) => {
  await query('DELETE FROM wishlist_items WHERE product_id = $2 AND wishlist_id IN (SELECT id FROM wishlists WHERE user_id = $1)', [req.user.id, toId(req.params.productId)]);
  ok(res, { removed: true });
}));

// Checkout: prices/totals in the body are ignored by design
router.post('/orders', ...customer, orderLimiter, asyncHandler(async (req, res) => ok(res, await orders.checkout(req.user, req.body, req.headers['idempotency-key'], locale(req)), 201)));
router.get('/orders', ...customer, asyncHandler(async (req, res) => { const pg = paginate(req.query); const { items, total } = await orders.listOrders(req.user.id, pg); ok(res, items, 200, meta(pg.page, pg.limit, total)); }));
router.get('/orders/:id', ...customer, asyncHandler(async (req, res) => ok(res, await orders.getOrder(req.user.id, toId(req.params.id)))));
router.get('/orders/:id/tracking', ...customer, asyncHandler(async (req, res) => { const o = await orders.getOrder(req.user.id, toId(req.params.id)); ok(res, { status: o.status, packages: o.packages.map((p) => ({ store: p.store_name, status: p.status, history: p.history })) }); }));
router.post('/orders/:id/cancel', ...customer, asyncHandler(async (req, res) => { await orders.customerCancel(req.user.id, toId(req.params.id)); ok(res, await orders.getOrder(req.user.id, toId(req.params.id))); }));

// Payments. Only a signature-verified callback can mark a payment successful.
router.post('/payments/webhook/:provider', asyncHandler(async (req, res) => {
  if (req.params.provider !== 'mock' || env.isProd) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const sigBuf = Buffer.from(String(req.headers['x-signature'] || ''), 'utf8');
  const expBuf = Buffer.from(orders.sign(env.mockPaymentSecret, req.rawBody || ''), 'utf8');
  const verified = sigBuf.length === expBuf.length && require('crypto').timingSafeEqual(sigBuf, expBuf);
  if (!verified) throw new ApiError(401, 'BAD_SIGNATURE', 'Invalid signature');
  const b = req.body || {};
  const eventId = str(b.eventId, { max: 120, field: 'eventId' });
  const paymentId = int(b.paymentId, { field: 'paymentId' });
  ok(res, await orders.handlePaymentCallback({ provider: 'mock', eventId, paymentId, outcome: b.outcome, amount: b.amount }, true));
}));
// Dev-only sandbox button: builds a signed callback and routes it through the same handler
router.post('/payments/mock/:paymentId/resolve', ...customer, asyncHandler(async (req, res) => {
  if (env.isProd) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const { rows: [p] } = await query(`SELECT p.id, p.amount FROM payments p JOIN orders o ON o.id = p.order_id WHERE p.id = $1 AND o.user_id = $2 AND p.provider = 'mock'`, [toId(req.params.paymentId), req.user.id]);
  if (!p) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  const outcome = req.body.outcome === 'fail' ? 'fail' : 'success';
  ok(res, await orders.handlePaymentCallback({ provider: 'mock', eventId: `mock-${p.id}-${outcome}`, paymentId: p.id, outcome, amount: p.amount }, true));
}));
module.exports = router;
