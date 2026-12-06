const ApiError = require('../utils/ApiError');
const { toSantim } = require('../utils/money');

async function setting(c, key, fallback) {
  const { rows } = await c.query('SELECT value FROM platform_settings WHERE key = $1', [key]);
  return rows[0] ? rows[0].value : fallback;
}
// most specific zone wins: city+region -> region
async function resolveZone(c, region, city) {
  const { rows } = await c.query(
    `SELECT * FROM delivery_zones WHERE region = $1 AND (city IS NULL OR lower(city) = lower($2))
     ORDER BY (city IS NOT NULL) DESC LIMIT 1`, [region, city || '']);
  const z = rows[0];
  if (!z || !z.is_available) throw new ApiError(422, 'DELIVERY_UNAVAILABLE', 'We do not deliver to this area yet');
  return z;
}
// Validates + prices a coupon. `lock` takes a row lock (checkout) so usage limits hold under concurrency.
async function applyCoupon(c, code, userId, subtotalS, feeS, lock) {
  const { rows: [cp] } = await c.query(`SELECT * FROM coupons WHERE code = $1 ${lock ? 'FOR UPDATE' : ''}`, [code]);
  const bad = (m) => { throw new ApiError(422, 'COUPON_INVALID', m); };
  if (!cp || !cp.is_active) bad('Invalid coupon');
  const now = new Date();
  if ((cp.starts_at && now < cp.starts_at) || (cp.ends_at && now > cp.ends_at)) bad('Coupon expired');
  if (subtotalS < toSantim(cp.min_order_total)) bad('Order total too low for this coupon');
  if (cp.usage_limit !== null && cp.used_count >= cp.usage_limit) bad('Coupon fully used');
  const { rows: [{ n }] } = await c.query('SELECT COUNT(*)::int AS n FROM coupon_usages WHERE coupon_id = $1 AND user_id = $2', [cp.id, userId]);
  if (n >= cp.per_user_limit) bad('You already used this coupon');
  let discount = 0;
  if (cp.type === 'percent') discount = Math.floor((subtotalS * Number(cp.value)) / 100);
  else if (cp.type === 'fixed') discount = toSantim(cp.value);
  else discount = feeS; // free_delivery
  if (cp.max_discount !== null) discount = Math.min(discount, toSantim(cp.max_discount));
  discount = Math.min(discount, cp.type === 'free_delivery' ? feeS : subtotalS);
  return { coupon: cp, discount };
}
// All integer santim. Totals: grand = subtotal - discount + fee
async function price(c, { lines, region, city, couponCode, userId, lock }) {
  const subtotal = lines.reduce((s, l) => s + l.line_total_santim, 0);
  const zone = await resolveZone(c, region, city);
  let fee = toSantim(zone.fee);
  if (zone.free_delivery_threshold !== null && subtotal >= toSantim(zone.free_delivery_threshold)) fee = 0;
  let discount = 0; let coupon = null;
  if (couponCode) ({ coupon, discount } = await applyCoupon(c, couponCode, userId, subtotal, fee, lock));
  const grand = subtotal - discount + fee;
  const rate = Number(await setting(c, 'tax_rate', 0));
  const tax = rate > 0 ? Math.round(grand * rate / (1 + rate)) : 0; // prices are tax-inclusive
  return { subtotal, discount, fee, grand, tax, zone, coupon };
}
module.exports = { price, setting, resolveZone, applyCoupon };
