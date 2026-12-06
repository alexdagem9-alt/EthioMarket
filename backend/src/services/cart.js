const { query } = require('../database/query');
const ApiError = require('../utils/ApiError');
const { toSantim, fromSantim } = require('../utils/money');
const { VARIANT_PRICE } = require('./sql');

async function cartId(c, userId) {
  const r = await c.query('INSERT INTO carts(user_id) VALUES ($1) ON CONFLICT (user_id) DO UPDATE SET user_id = EXCLUDED.user_id RETURNING id', [userId]);
  return r.rows[0].id;
}
// Live prices always; the cart stores only variant + quantity.
async function loadLines(c, userId, lang) {
  const { rows } = await c.query(
    `SELECT ci.id, ci.quantity, v.id AS variant_id, v.sku, v.option_values, v.stock_quantity, v.is_active AS variant_active,
       p.id AS product_id, p.slug, p.status, p.store_id, s.name AS store_name, s.is_active AS store_active,
       COALESCE(t.name, te.name) AS name, ${VARIANT_PRICE} AS unit_price,
       (SELECT url FROM product_images i WHERE i.product_id = p.id ORDER BY is_primary DESC, sort_order LIMIT 1) AS image_url
     FROM carts ca JOIN cart_items ci ON ci.cart_id = ca.id JOIN product_variants v ON v.id = ci.variant_id
     JOIN products p ON p.id = v.product_id JOIN stores s ON s.id = p.store_id
     JOIN product_translations te ON te.product_id = p.id AND te.locale = 'en'
     LEFT JOIN product_translations t ON t.product_id = p.id AND t.locale = $2
     WHERE ca.user_id = $1 ORDER BY ci.id`, [userId, lang]);
  return rows.map((r) => {
    const available = r.variant_active && r.status === 'active' && r.store_active && r.stock_quantity >= r.quantity;
    return { ...r, available, line_total_santim: toSantim(r.unit_price) * r.quantity };
  });
}
async function getCart(userId, lang) {
  const lines = await loadLines({ query }, userId, lang);
  const subtotal = lines.filter((l) => l.available).reduce((s, l) => s + l.line_total_santim, 0);
  return { items: lines.map(({ line_total_santim, ...l }) => ({ ...l, line_total: fromSantim(line_total_santim) })), subtotal: fromSantim(subtotal) };
}
async function addItem(userId, variantId, quantity) {
  const { rows: [v] } = await query(
    `SELECT v.id, v.stock_quantity FROM product_variants v JOIN products p ON p.id = v.product_id JOIN stores s ON s.id = p.store_id
     WHERE v.id = $1 AND v.is_active AND p.status = 'active' AND s.is_active`, [variantId]);
  if (!v) throw new ApiError(404, 'NOT_FOUND', 'Item not available');
  const id = await cartId({ query }, userId);
  const { rows: [ex] } = await query('SELECT quantity FROM cart_items WHERE cart_id = $1 AND variant_id = $2', [id, variantId]);
  const total = Math.min(99, (ex ? ex.quantity : 0) + quantity);
  if (total > v.stock_quantity) throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Not enough stock', [{ field: 'quantity', code: 'MAX_STOCK', max: v.stock_quantity }]);
  await query(`INSERT INTO cart_items(cart_id, variant_id, quantity) VALUES ($1,$2,$3)
               ON CONFLICT (cart_id, variant_id) DO UPDATE SET quantity = $3`, [id, variantId, total]);
}
async function setQty(userId, itemId, quantity) {
  const { rows: [r] } = await query(
    `SELECT ci.id, v.stock_quantity FROM cart_items ci JOIN carts ca ON ca.id = ci.cart_id JOIN product_variants v ON v.id = ci.variant_id
     WHERE ci.id = $1 AND ca.user_id = $2`, [itemId, userId]);
  if (!r) throw new ApiError(404, 'NOT_FOUND', 'Not found');
  if (quantity > r.stock_quantity) throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Not enough stock', [{ field: 'quantity', code: 'MAX_STOCK', max: r.stock_quantity }]);
  await query('UPDATE cart_items SET quantity = $1 WHERE id = $2', [quantity, itemId]);
}
async function removeItem(userId, itemId) {
  const r = await query('DELETE FROM cart_items WHERE id = $1 AND cart_id IN (SELECT id FROM carts WHERE user_id = $2)', [itemId, userId]);
  if (!r.rowCount) throw new ApiError(404, 'NOT_FOUND', 'Not found');
}
module.exports = { getCart, addItem, setQty, removeItem, loadLines, cartId };
