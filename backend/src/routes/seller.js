const router = require('express').Router();
const { query, withTransaction } = require('../database/query');
const { authenticate, authorize, requireApprovedSeller } = require('../middleware/auth');
const { asyncHandler, paginate, meta, toId, slugify, str, int, price, locale } = require('../utils/helpers');
const ApiError = require('../utils/ApiError');
const catalog = require('../services/catalog'); const orders = require('../services/orders'); const pricing = require('../services/pricing');
const { upload, saveProductImages } = require('../middleware/upload');
const ok = (res, data, s = 200, m) => res.status(s).json({ success: true, data, ...(m ? { meta: m } : {}) });

router.post('/seller/apply', authenticate, asyncHandler(async (req, res) => {
  if (req.user.role !== 'customer') throw new ApiError(409, 'ALREADY_SELLER', 'Not allowed');
  const b = req.body;
  const name = str(b.businessName, { min: 2, max: 100, field: 'businessName' });
  await withTransaction(async (c) => {
    const { rows: ex } = await c.query('SELECT 1 FROM seller_profiles WHERE user_id = $1', [req.user.id]);
    if (ex[0]) throw new ApiError(409, 'ALREADY_APPLIED', 'Application already exists');
    const { rows: [sp] } = await c.query('INSERT INTO seller_profiles(user_id, business_name, business_type, phone, region, city) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id',
      [req.user.id, name, b.businessType ? String(b.businessType).slice(0, 60) : null, b.phone ? String(b.phone).slice(0, 20) : null, b.region ? String(b.region).slice(0, 60) : null, b.city ? String(b.city).slice(0, 60) : null]);
    let slug = slugify(name); const { rows: clash } = await c.query('SELECT 1 FROM stores WHERE slug = $1', [slug]);
    if (clash[0]) slug += `-${sp.id}`;
    await c.query('INSERT INTO stores(seller_profile_id, slug, name, region, city, description_en) VALUES ($1,$2,$3,$4,$5,$6)', [sp.id, slug, name, b.region || null, b.city || null, b.description ? String(b.description).slice(0, 1000) : null]);
  });
  ok(res, { status: 'pending' }, 201);
}));

const seller = [authenticate, authorize('seller'), requireApprovedSeller];
router.get('/seller/store', ...seller, asyncHandler(async (req, res) => ok(res, (await query('SELECT slug, name, description_en, description_am, region, city, is_active FROM stores WHERE id = $1', [req.store.id])).rows[0])));
router.put('/seller/store', ...seller, asyncHandler(async (req, res) => {
  const b = req.body;
  const { rows: [s] } = await query('UPDATE stores SET name = $2, description_en = $3, description_am = $4, region = $5, city = $6 WHERE id = $1 RETURNING slug, name, description_en, description_am, region, city',
    [req.store.id, str(b.name, { min: 2, max: 100, field: 'name' }), b.descriptionEn ? String(b.descriptionEn).slice(0, 1000) : null, b.descriptionAm ? String(b.descriptionAm).slice(0, 1000) : null, b.region || null, b.city || null]);
  ok(res, s);
}));
router.get('/seller/dashboard', ...seller, asyncHandler(async (req, res) => {
  const s = req.store.id;
  const [rev, pend, low, prods] = await Promise.all([
    query(`SELECT COALESCE(SUM(subtotal),0) AS revenue, COUNT(*)::int AS orders FROM seller_orders WHERE store_id = $1 AND status <> 'cancelled'`, [s]),
    query(`SELECT COUNT(*)::int AS n FROM seller_orders WHERE store_id = $1 AND status = 'pending'`, [s]),
    query(`SELECT v.id, v.sku, v.stock_quantity, t.name FROM product_variants v JOIN products p ON p.id = v.product_id JOIN product_translations t ON t.product_id = p.id AND t.locale = 'en'
           WHERE p.store_id = $1 AND p.status = 'active' AND v.stock_quantity <= v.low_stock_threshold ORDER BY v.stock_quantity LIMIT 10`, [s]),
    query(`SELECT COUNT(*)::int AS n FROM products WHERE store_id = $1 AND status <> 'inactive'`, [s]),
  ]);
  ok(res, { revenue: rev.rows[0].revenue, orders: rev.rows[0].orders, pendingOrders: pend.rows[0].n, lowStock: low.rows, products: prods.rows[0].n });
}));
router.get('/seller/analytics', ...seller, asyncHandler(async (req, res) => {
  const days = { '7d': 7, '30d': 30, '90d': 90 }[req.query.range] || 30;
  const series = await query(`SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day, SUM(subtotal) AS revenue, COUNT(*)::int AS orders
    FROM seller_orders WHERE store_id = $1 AND status <> 'cancelled' AND created_at > now() - ($2 || ' days')::interval GROUP BY 1 ORDER BY 1`, [req.store.id, String(days)]);
  const top = await query(`SELECT oi.product_name_snapshot AS name, SUM(oi.quantity)::int AS units, SUM(oi.line_total) AS revenue FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id
    WHERE so.store_id = $1 AND so.status <> 'cancelled' GROUP BY 1 ORDER BY units DESC LIMIT 5`, [req.store.id]);
  ok(res, { series: series.rows, topProducts: top.rows });
}));

// products (store_id from session; ownership enforced in SQL)
router.post('/seller/uploads', ...seller, upload.array('images', 6), asyncHandler(async (req, res) => {
  ok(res, { files: saveProductImages(req.files) }, 201);
}));

router.get('/seller/products', ...seller, asyncHandler(async (req, res) => {
  const { rows } = await query(`SELECT p.id, p.slug, p.status, p.category_id, p.base_price, p.sale_price, p.image_fit, p.rejection_reason,
      t.name, ta.name AS name_am, t.description AS description_en, ta.description AS description_am,
      (SELECT COALESCE(SUM(stock_quantity),0)::int FROM product_variants v WHERE v.product_id = p.id) AS stock,
      (SELECT url FROM product_images i WHERE i.product_id = p.id AND is_primary LIMIT 1) AS image_url,
      COALESCE((SELECT json_agg(json_build_object('id', i.id, 'url', i.url, 'is_primary', i.is_primary) ORDER BY i.sort_order, i.id)
                FROM product_images i WHERE i.product_id = p.id), '[]'::json) AS images,
      COALESCE((SELECT json_agg(json_build_object('id', v.id, 'sku', v.sku, 'option_values', v.option_values, 'stock_quantity', v.stock_quantity, 'price_override', v.price_override) ORDER BY v.id)
                FROM product_variants v WHERE v.product_id = p.id), '[]'::json) AS variants
    FROM products p JOIN product_translations t ON t.product_id = p.id AND t.locale = 'en'
    LEFT JOIN product_translations ta ON ta.product_id = p.id AND ta.locale = 'am'
    WHERE p.store_id = $1 ORDER BY p.id DESC`, [req.store.id]);
  ok(res, rows);
}));

const ALLOWED_IMG = /^((https:\/\/[^\s]{3,500})|(\/(?:images|uploads|api\/uploads)\/[^\s]{3,500}))$/;
function parseImages(b) {
  const raw = Array.isArray(b.images) ? b.images : (b.imageUrl ? [b.imageUrl] : []);
  const seen = new Set(); const out = [];
  for (const item of raw.slice(0, 8)) {
    const u = String(typeof item === 'string' ? item : item?.url || '').trim();
    if (!u) continue;
    if (!ALLOWED_IMG.test(u)) throw new ApiError(422, 'VALIDATION_FAILED', 'Image must be an https URL or uploaded asset', [{ field: 'imageUrl', code: 'INVALID' }]);
    if (!seen.has(u)) { seen.add(u); out.push(u); }
  }
  return out;
}
function productBody(b) {
  const basePrice = price(b.basePrice, 'basePrice');
  const salePrice = b.salePrice !== undefined && b.salePrice !== null && b.salePrice !== '' ? price(b.salePrice, 'salePrice') : null;
  if (salePrice !== null && Number(salePrice) >= Number(basePrice)) throw new ApiError(422, 'VALIDATION_FAILED', 'Sale price must be lower', [{ field: 'salePrice', code: 'INVALID' }]);
  const images = parseImages(b);
  const imageFit = b.imageFit === 'contain' ? 'contain' : 'cover';
  return { nameEn: str(b.nameEn, { min: 2, max: 150, field: 'nameEn' }), descriptionEn: b.descriptionEn ? String(b.descriptionEn).slice(0, 4000) : null,
    nameAm: String(b.nameAm || '').trim() ? str(b.nameAm, { max: 150, field: 'nameAm' }) : null, descriptionAm: b.descriptionAm ? String(b.descriptionAm).slice(0, 4000) : null,
    categoryId: int(b.categoryId, { field: 'categoryId' }), basePrice, salePrice, stock: int(b.stock ?? 0, { min: 0, max: 1e6, field: 'stock' }),
    imageUrl: images[0] || null, images, hasImages: b.images !== undefined || b.imageUrl !== undefined, imageFit, publish: b.publish !== false };
}
router.post('/products', ...seller, asyncHandler(async (req, res) => {
  const d = productBody(req.body);
  const { rows: [cat] } = await query('SELECT 1 FROM categories WHERE id = $1 AND is_active', [d.categoryId]);
  if (!cat) throw new ApiError(422, 'VALIDATION_FAILED', 'Unknown category', [{ field: 'categoryId', code: 'INVALID' }]);
  const moderation = await pricing.setting({ query }, 'product_moderation_enabled', true);
  ok(res, await catalog.createProduct(req.store.id, d, moderation), 201);
}));
router.put('/products/:id', authenticate, authorize('seller', 'admin'), asyncHandler(async (req, res) => {
  const id = toId(req.params.id); const d = productBody(req.body);
  const { rows: [cat] } = await query('SELECT 1 FROM categories WHERE id = $1 AND is_active', [d.categoryId]);
  if (!cat) throw new ApiError(422, 'VALIDATION_FAILED', 'Unknown category', [{ field: 'categoryId', code: 'INVALID' }]);
  const owner = req.user.role === 'admin' ? '' : 'AND store_id = (SELECT st.id FROM stores st JOIN seller_profiles sp ON sp.id = st.seller_profile_id WHERE sp.user_id = $7 AND sp.status = \'approved\')';
  const moderation = await pricing.setting({ query }, 'product_moderation_enabled', true);
  const args = [id, d.categoryId, d.basePrice, d.salePrice, d.imageFit, req.user.role === 'admin' ? 'x' : moderation ? 'pending_review' : 'active'];
  if (owner) args.push(req.user.id);
  const updated = await withTransaction(async (c) => {
    const r = await c.query(`UPDATE products SET category_id = $2, base_price = $3, sale_price = $4, image_fit = $5,
        status = CASE WHEN $6 = 'x' OR status = 'draft' THEN status ELSE $6 END WHERE id = $1 ${owner} RETURNING id, slug, status`, args);
    if (!r.rows[0]) throw new ApiError(404, 'NOT_FOUND', 'Product not found');
    await c.query(`INSERT INTO product_translations(product_id, locale, name, description) VALUES ($1,'en',$2,$3) ON CONFLICT (product_id, locale) DO UPDATE SET name = $2, description = $3`, [id, d.nameEn, d.descriptionEn]);
    if (d.nameAm) await c.query(`INSERT INTO product_translations(product_id, locale, name, description) VALUES ($1,'am',$2,$3) ON CONFLICT (product_id, locale) DO UPDATE SET name = $2, description = $3`, [id, d.nameAm, d.descriptionAm]);
    if (d.hasImages) await catalog.syncProductImages(c, id, d.images, d.nameEn, d.nameAm);
    return r.rows[0];
  });
  ok(res, updated);
}));
router.put('/products/:id/images', authenticate, authorize('seller', 'admin'), asyncHandler(async (req, res) => {
  const id = toId(req.params.id); const images = parseImages({ images: req.body.images });
  const owner = req.user.role === 'admin' ? '' : 'AND store_id = (SELECT st.id FROM stores st JOIN seller_profiles sp ON sp.id = st.seller_profile_id WHERE sp.user_id = $2 AND sp.status = \'approved\')';
  const rows = await withTransaction(async (c) => {
    const { rows: [p] } = await c.query(`SELECT p.id, t.name FROM products p JOIN product_translations t ON t.product_id = p.id AND t.locale = 'en' WHERE p.id = $1 ${owner}`, owner ? [id, req.user.id] : [id]);
    if (!p) throw new ApiError(404, 'NOT_FOUND', 'Product not found');
    await catalog.syncProductImages(c, id, images, p.name, null);
    return (await c.query('SELECT id, url, is_primary, sort_order FROM product_images WHERE product_id = $1 ORDER BY sort_order, id', [id])).rows;
  });
  ok(res, rows);
}));
router.delete('/products/:id', authenticate, authorize('seller', 'admin'), asyncHandler(async (req, res) => {
  const own = req.user.role === 'admin' ? '' : 'AND store_id IN (SELECT st.id FROM stores st JOIN seller_profiles sp ON sp.id = st.seller_profile_id WHERE sp.user_id = $2 AND sp.status = \'approved\')';
  const r = await query(`UPDATE products SET status = 'inactive' WHERE id = $1 ${own}`, own ? [toId(req.params.id), req.user.id] : [toId(req.params.id)]);
  if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Product not found'); ok(res, { inactive: true });
}));
router.put('/products/:id/variants', ...seller, asyncHandler(async (req, res) => {
  const id = toId(req.params.id);
  const { rows: [p] } = await query('SELECT id FROM products WHERE id = $1 AND store_id = $2', [id, req.store.id]);
  if (!p) throw new ApiError(404, 'NOT_FOUND', 'Product not found');
  const list = Array.isArray(req.body.variants) ? req.body.variants.slice(0, 50) : [];
  await withTransaction(async (c) => {
    for (const v of list) {
      const stock = int(v.stockQuantity, { min: 0, max: 1e6, field: 'stockQuantity' });
      const override = v.priceOverride !== undefined && v.priceOverride !== null && v.priceOverride !== '' ? price(v.priceOverride, 'priceOverride') : null;
      const r = await c.query('UPDATE product_variants SET stock_quantity = $3, price_override = $4 WHERE id = $1 AND product_id = $2', [int(v.id), id, stock, override]);
      if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Variant not found');
    }
  });
  ok(res, (await query('SELECT id, sku, stock_quantity, price_override FROM product_variants WHERE product_id = $1 ORDER BY id', [id])).rows);
}));

// orders: only this store's seller_orders
router.get('/seller/orders', ...seller, asyncHandler(async (req, res) => {
  const pg = paginate(req.query); const st = req.query.status || null;
  const { rows } = await query(`SELECT so.id, so.status, so.subtotal, so.created_at, o.order_number, o.customer_name, o.shipping_address->>'city' AS city
    FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE so.store_id = $1 AND ($2::text IS NULL OR so.status = $2) ORDER BY so.created_at DESC LIMIT $3 OFFSET $4`, [req.store.id, st, pg.limit, pg.offset]);
  const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM seller_orders WHERE store_id = $1 AND ($2::text IS NULL OR status = $2)', [req.store.id, st]);
  ok(res, rows, 200, meta(pg.page, pg.limit, n));
}));
router.get('/seller/orders/:id', ...seller, asyncHandler(async (req, res) => {
  const { rows: [so] } = await query(`SELECT so.id, so.status, so.subtotal, so.created_at, o.order_number, o.customer_name, o.customer_phone, o.shipping_address, o.payment_method, o.delivery_notes
    FROM seller_orders so JOIN orders o ON o.id = so.order_id WHERE so.id = $1 AND so.store_id = $2`, [toId(req.params.id), req.store.id]);
  if (!so) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
  so.items = (await query('SELECT product_name_snapshot AS name, variant_label_snapshot AS variant, unit_price, quantity, line_total FROM order_items WHERE seller_order_id = $1', [so.id])).rows;
  so.history = (await query('SELECT from_status, to_status, note, created_at FROM order_status_history WHERE seller_order_id = $1 ORDER BY id', [so.id])).rows;
  ok(res, so);
}));
router.post('/seller/orders/:id/status', ...seller, asyncHandler(async (req, res) => {
  await orders.changeStatus(toId(req.params.id), String(req.body.status), req.user, req.body.note ? String(req.body.note).slice(0, 300) : null, req.store.id);
  ok(res, { updated: true });
}));
router.get('/seller/reviews', ...seller, asyncHandler(async (req, res) => ok(res, (await query(
  `SELECT r.id, r.rating, r.title, r.body, r.created_at, t.name AS product FROM reviews r JOIN products p ON p.id = r.product_id JOIN product_translations t ON t.product_id = p.id AND t.locale='en'
   WHERE p.store_id = $1 AND r.status = 'visible' ORDER BY r.id DESC LIMIT 50`, [req.store.id])).rows)));
module.exports = router;
