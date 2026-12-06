const { query, withTransaction } = require('../database/query');
const ApiError = require('../utils/ApiError');
const { slugify } = require('../utils/helpers');
const { PRODUCT_PRICE, SALE_ACTIVE } = require('./sql');

const SORTS = { newest: 'p.created_at DESC', price_asc: 'price ASC', price_desc: 'price DESC', popular: 'p.sold_count DESC, p.id', rating: 'p.rating_avg DESC, p.rating_count DESC' };

const CARD_SELECT = `
  p.id, p.slug, COALESCE(t.name, te.name) AS name, p.rating_avg, p.rating_count, p.sold_count, p.is_featured, p.is_demo, p.image_fit,
  s.name AS store_name, s.slug AS store_slug, c.slug AS category_slug, COALESCE(ct.name, cte.name) AS category_name,
  ${PRODUCT_PRICE} AS price, (CASE WHEN ${SALE_ACTIVE} THEN p.base_price END) AS original_price,
  (SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY is_primary DESC, sort_order LIMIT 1) AS image_url,
  (SELECT COALESCE(SUM(stock_quantity),0) FROM product_variants v WHERE v.product_id = p.id AND v.is_active) AS stock`;
const CARD_FROM = `
  FROM products p
  JOIN stores s ON s.id = p.store_id AND s.is_active
  JOIN categories c ON c.id = p.category_id
  JOIN category_translations cte ON cte.category_id = c.id AND cte.locale = 'en'
  LEFT JOIN category_translations ct ON ct.category_id = c.id AND ct.locale = $1
  JOIN product_translations te ON te.product_id = p.id AND te.locale = 'en'
  LEFT JOIN product_translations t ON t.product_id = p.id AND t.locale = $1`;

async function listProducts(q, lang, { limit, offset }) {
  const num = (v) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : null);
  const search = typeof q.q === 'string' && q.q.trim() ? q.q.trim().slice(0, 80) : null;
  const params = [
    lang, q.category ? String(q.category) : null, num(q.minPrice), num(q.maxPrice), search,
    num(q.minRating), q.store ? String(q.store) : null,
  ];
  const where = `WHERE p.status = 'active'
    AND ($2::text IS NULL OR c.slug = $2 OR c.parent_id = (SELECT id FROM categories WHERE slug = $2))
    AND ($3::numeric IS NULL OR ${PRODUCT_PRICE} >= $3) AND ($4::numeric IS NULL OR ${PRODUCT_PRICE} <= $4)
    AND ($5::text IS NULL OR EXISTS (SELECT 1 FROM product_translations px WHERE px.product_id = p.id AND (px.name ILIKE '%' || $5 || '%' OR px.name % $5)))
    AND ($6::numeric IS NULL OR p.rating_avg >= $6) AND ($7::text IS NULL OR s.slug = $7)
    ${q.inStock === 'true' ? 'AND EXISTS (SELECT 1 FROM product_variants v WHERE v.product_id = p.id AND v.is_active AND v.stock_quantity > 0)' : ''}
    ${q.onSale === 'true' ? `AND ${SALE_ACTIVE}` : ''}
    ${q.newArrivals === 'true' ? "AND p.created_at > now() - interval '30 days'" : ''}`;
  const order = SORTS[q.sort] || SORTS.newest; // whitelist: user text never reaches SQL
  const { rows } = await query(
    `SELECT ${CARD_SELECT} ${CARD_FROM} ${where} ORDER BY ${order} LIMIT $8 OFFSET $9`, [...params, limit, offset]);
  const { rows: [{ count }] } = await query(`SELECT COUNT(*)::int AS count ${CARD_FROM} ${where}`, params);
  return { items: rows, total: count };
}

async function categories(lang) {
  const { rows } = await query(
    `SELECT c.id, c.slug, c.parent_id, c.image_url, COALESCE(t.name, te.name) AS name,
       (SELECT COUNT(*)::int FROM products p WHERE p.status='active' AND (p.category_id = c.id OR p.category_id IN (SELECT id FROM categories WHERE parent_id = c.id))) AS product_count
     FROM categories c JOIN category_translations te ON te.category_id = c.id AND te.locale = 'en'
     LEFT JOIN category_translations t ON t.category_id = c.id AND t.locale = $1
     WHERE c.is_active ORDER BY c.sort_order, c.id`, [lang]);
  return rows;
}

async function home(lang) {
  const sel = (where, order, n = 8) => query(`SELECT ${CARD_SELECT} ${CARD_FROM} WHERE p.status='active' ${where} ORDER BY ${order} LIMIT ${n}`, [lang]).then((r) => r.rows);
  const [cats, featured, trending, best, fresh, offers, localShowcase, banners, stores, featuredReviews, ann] = await Promise.all([
    categories(lang),
    sel('AND p.is_featured', 'p.sold_count DESC'),
    sel('', 'p.rating_avg DESC, p.sold_count DESC, p.id DESC'),
    sel('', 'p.sold_count DESC, p.id'),
    sel('', 'p.created_at DESC'),
    sel(`AND ${SALE_ACTIVE}`, 'p.created_at DESC', 4),
    sel("AND c.slug IN ('coffee','spices','clothing','crafts','honey','leather','jewelry','gifts')", 'p.is_featured DESC, p.sold_count DESC', 8),
    query('SELECT id, placement, title_en, title_am, subtitle_en, subtitle_am, image_url, link_url FROM banners WHERE is_active ORDER BY sort_order, id').then((r) => r.rows),
    query(`SELECT slug, name, city, region, banner_url, logo_url, COALESCE(NULLIF(description_${lang === 'am' ? 'am' : 'en'}, ''), description_en) AS description, is_demo FROM stores WHERE is_active ORDER BY id LIMIT 5`).then((r) => r.rows),
    query(`SELECT r.id, r.rating, r.title, r.body, r.is_demo, r.created_at, u.full_name AS author,
             p.slug AS product_slug, COALESCE(pt.name, pte.name) AS product_name,
             (SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY is_primary DESC, sort_order LIMIT 1) AS product_image
           FROM reviews r JOIN users u ON u.id = r.user_id JOIN products p ON p.id = r.product_id AND p.status = 'active'
           JOIN product_translations pte ON pte.product_id = p.id AND pte.locale = 'en'
           LEFT JOIN product_translations pt ON pt.product_id = p.id AND pt.locale = $1
           WHERE r.status = 'visible' AND r.rating >= 4 ORDER BY r.is_demo ASC, r.created_at DESC LIMIT 6`, [lang]).then((r) => r.rows),
    query("SELECT value FROM platform_settings WHERE key = 'site_announcement'").then((r) => r.rows[0]?.value || null),
  ]);
  return { banners, categories: cats, featured, trending, bestSelling: best, newArrivals: fresh, offers, localShowcase, stores, featuredReviews, announcement: ann };
}

async function productDetail(idOrSlug, lang, viewer) {
  const isId = /^\d+$/.test(idOrSlug);
  const { rows } = await query(
    `SELECT ${CARD_SELECT}, COALESCE(t.description, te.description) AS description, COALESCE(t.specs, te.specs) AS specs, p.status, p.store_id,
       s.description_en AS store_description, s.city AS store_city, s.region AS store_region, s.is_demo AS store_is_demo
     ${CARD_FROM} WHERE ${isId ? 'p.id = $2' : 'p.slug = $2'}`, [lang, isId ? Number(idOrSlug) : idOrSlug]);
  const p = rows[0];
  if (!p || p.status !== 'active') throw new ApiError(404, 'NOT_FOUND', 'Product not found');
  const [images, variants, related] = await Promise.all([
    query('SELECT id, url, alt_en, alt_am, is_primary FROM product_images WHERE product_id = $1 ORDER BY sort_order', [p.id]).then((r) => r.rows),
    query(`SELECT v.id, v.sku, v.option_values, v.stock_quantity, v.is_default,
             COALESCE(v.price_override, ${PRODUCT_PRICE}) AS price FROM product_variants v JOIN products p ON p.id = v.product_id
           WHERE v.product_id = $1 AND v.is_active ORDER BY v.is_default DESC, v.id`, [p.id]).then((r) => r.rows),
    query(`SELECT ${CARD_SELECT} ${CARD_FROM} WHERE p.status='active' AND p.category_id = (SELECT category_id FROM products WHERE id = $2) AND p.id <> $2 ORDER BY p.sold_count DESC LIMIT 4`, [lang, p.id]).then((r) => r.rows),
  ]);
  return { ...p, images, variants, related };
}

async function productReviews(productId, { limit, offset }) {
  const { rows } = await query(
    `SELECT r.id, r.rating, r.title, r.body, r.is_demo, r.created_at, u.full_name AS author
     FROM reviews r JOIN users u ON u.id = r.user_id WHERE r.product_id = $1 AND r.status = 'visible'
     ORDER BY r.created_at DESC LIMIT $2 OFFSET $3`, [productId, limit, offset]);
  const { rows: [{ count }] } = await query(`SELECT COUNT(*)::int AS count FROM reviews WHERE product_id = $1 AND status='visible'`, [productId]);
  return { items: rows, total: count };
}

async function refreshRating(c, productId) {
  await c.query(`UPDATE products SET
    rating_avg = COALESCE((SELECT ROUND(AVG(rating)::numeric,2) FROM reviews WHERE product_id=$1 AND status='visible'),0),
    rating_count = (SELECT COUNT(*) FROM reviews WHERE product_id=$1 AND status='visible') WHERE id = $1`, [productId]);
}
async function addReview(userId, productId, { rating, title, body }) {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new ApiError(422, 'VALIDATION_FAILED', 'Rating 1-5', [{ field: 'rating', code: 'INVALID' }]);
  return withTransaction(async (c) => {
    const { rows } = await c.query(
      `SELECT oi.id FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id JOIN orders o ON o.id = so.order_id
       WHERE o.user_id = $1 AND oi.product_id = $2 AND so.status = 'delivered' LIMIT 1`, [userId, productId]);
    if (!rows[0]) throw new ApiError(403, 'NOT_VERIFIED_BUYER', 'You can review after a delivered purchase');
    try {
      await c.query('INSERT INTO reviews(product_id, user_id, order_item_id, rating, title, body) VALUES ($1,$2,$3,$4,$5,$6)',
        [productId, userId, rows[0].id, rating, String(title || '').slice(0, 120) || null, String(body || '').slice(0, 2000) || null]);
    } catch (e) { if (e.code === '23505') throw new ApiError(409, 'ALREADY_REVIEWED', 'Already reviewed'); throw e; }
    await refreshRating(c, productId);
  });
}

// ---- seller writes (store_id always from session, never body) ----
async function uniqueSlug(c, base) {
  let slug = slugify(base); let n = 0;
  for (;;) {
    const { rows } = await c.query('SELECT 1 FROM products WHERE slug = $1', [n ? `${slug}-${n}` : slug]);
    if (!rows[0]) return n ? `${slug}-${n}` : slug; n += 1;
  }
}
async function syncProductImages(c, productId, images, altEn, altAm) {
  await c.query('DELETE FROM product_images WHERE product_id = $1', [productId]);
  const list = Array.isArray(images) ? images : [];
  for (const [idx, item] of list.entries()) {
    const url = typeof item === 'string' ? item : item?.url;
    if (!url) continue;
    await c.query(
      'INSERT INTO product_images(product_id, url, alt_en, alt_am, sort_order, is_primary) VALUES ($1,$2,$3,$4,$5,$6)',
      [productId, url, altEn || null, altAm || null, idx, idx === 0]);
  }
}

async function createProduct(storeId, d, moderation) {
  return withTransaction(async (c) => {
    const slug = await uniqueSlug(c, d.nameEn);
    const status = d.publish ? (moderation ? 'pending_review' : 'active') : 'draft';
    const { rows: [p] } = await c.query(
      `INSERT INTO products(store_id, category_id, slug, base_price, sale_price, image_fit, status) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, slug, status`,
      [storeId, d.categoryId, slug, d.basePrice, d.salePrice, d.imageFit || 'cover', status]);
    await c.query('INSERT INTO product_translations(product_id, locale, name, description) VALUES ($1,$2,$3,$4)', [p.id, 'en', d.nameEn, d.descriptionEn]);
    if (d.nameAm) await c.query('INSERT INTO product_translations(product_id, locale, name, description) VALUES ($1,$2,$3,$4)', [p.id, 'am', d.nameAm, d.descriptionAm]);
    await c.query('INSERT INTO product_variants(product_id, sku, stock_quantity, is_default) VALUES ($1,$2,$3,true)', [p.id, `SKU-${p.id}-${Date.now().toString(36)}`.toUpperCase(), d.stock]);
    const imgs = d.images?.length ? d.images : (d.imageUrl ? [d.imageUrl] : []);
    if (imgs.length) await syncProductImages(c, p.id, imgs, d.nameEn, d.nameAm);
    return p;
  });
}
module.exports = { listProducts, categories, home, productDetail, productReviews, addReview, createProduct, syncProductImages, refreshRating };
