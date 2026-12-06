const crypto = require('crypto');
const { query, withTransaction } = require('../database/query');
const ApiError = require('../utils/ApiError');
const { fromSantim, toSantim } = require('../utils/money');
const { normalizePhone } = require('../utils/phone');
const { loadLines, cartId } = require('./cart');
const pricing = require('./pricing');

// Forward-only transition table (a table, not ad-hoc ifs)
const TRANSITIONS = {
  pending: ['confirmed', 'cancelled'], confirmed: ['processing', 'cancelled'], processing: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery'], out_for_delivery: ['delivered'], delivered: [], cancelled: [],
};
const ORDER_RANK = ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered'];
function deriveStatus(statuses) {
  const active = statuses.filter((s) => s !== 'cancelled');
  if (!active.length) return 'cancelled';
  if (active.every((s) => s === 'delivered')) return 'delivered';
  return active.reduce((a, b) => (ORDER_RANK.indexOf(a) <= ORDER_RANK.indexOf(b) ? a : b));
}
async function recomputeStatus(c, orderId) {
  const { rows } = await c.query('SELECT status FROM seller_orders WHERE order_id = $1', [orderId]);
  const s = deriveStatus(rows.map((r) => r.status));
  await c.query('UPDATE orders SET status = $1 WHERE id = $2', [s, orderId]);
  return s;
}
const orderNumber = () => {
  const d = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  return `EM-${d}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
};
const label = (o) => Object.values(o || {}).join(' / ') || null;

async function notify(c, userId, type, payload) {
  await c.query('INSERT INTO notifications(user_id, type, payload) VALUES ($1,$2,$3)', [userId, type, payload]);
}

async function checkout(user, body, key, lang) {
  if (!key || typeof key !== 'string' || key.length < 8 || key.length > 100) throw new ApiError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header required');
  const method = body.paymentMethod;
  if (!['cod', 'mock'].includes(method)) throw new ApiError(422, 'VALIDATION_FAILED', 'Payment method not available', [{ field: 'paymentMethod', code: 'UNSUPPORTED' }]);
  if (method === 'mock' && require('../config/env').isProd) throw new ApiError(422, 'VALIDATION_FAILED', 'Payment method not available');
  const orderId = await withTransaction(async (c) => {
    const { rows: [dup] } = await c.query('SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2', [user.id, key]);
    if (dup) return dup.id; // duplicate submit -> same order
    // address: saved (owned) or inline
    let addr;
    if (body.addressId) {
      const { rows: [a] } = await c.query('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [Number(body.addressId), user.id]);
      if (!a) throw new ApiError(404, 'NOT_FOUND', 'Address not found');
      addr = a;
    } else {
      const a = body.address || {};
      const phone = normalizePhone(a.phone);
      if (!a.fullName || !phone || !a.region || !a.city || !a.addressLine) throw new ApiError(422, 'VALIDATION_FAILED', 'Address incomplete', [{ field: 'address', code: 'INCOMPLETE' }]);
      addr = { full_name: String(a.fullName).slice(0, 100), phone, region: String(a.region).slice(0, 60), city: String(a.city).slice(0, 60), sub_city: a.subCity ? String(a.subCity).slice(0, 60) : null, address_line: String(a.addressLine).slice(0, 200) };
    }
    const lines = await loadLines(c, user.id, lang);
    if (!lines.length) throw new ApiError(422, 'CART_EMPTY', 'Cart is empty');
    const unavailable = lines.find((l) => !l.variant_active || l.status !== 'active' || !l.store_active);
    if (unavailable) throw new ApiError(409, 'ITEM_UNAVAILABLE', 'An item is no longer available', [{ variantId: unavailable.variant_id }]);
    // atomic stock claim (0 rows => rollback => nothing leaks). Ordered by variant id to avoid deadlocks.
    for (const l of [...lines].sort((a, b) => a.variant_id - b.variant_id)) {
      const r = await c.query(
        'UPDATE product_variants SET stock_quantity = stock_quantity - $2 WHERE id = $1 AND is_active AND stock_quantity >= $2 RETURNING id', [l.variant_id, l.quantity]);
      if (!r.rowCount) throw new ApiError(409, 'INSUFFICIENT_STOCK', 'Not enough stock', [{ variantId: l.variant_id, name: l.name }]);
    }
    const minOrder = Number(await pricing.setting(c, 'min_order_total', 0));
    const p = await pricing.price(c, { lines, region: addr.region, city: addr.city, couponCode: body.couponCode ? String(body.couponCode).trim() : null, userId: user.id, lock: true });
    if (p.subtotal < toSantim(minOrder)) throw new ApiError(422, 'MIN_ORDER_NOT_MET', 'Minimum order not met');
    const shipping = { fullName: addr.full_name, phone: addr.phone, region: addr.region, city: addr.city, subCity: addr.sub_city, addressLine: addr.address_line };
    const { rows: [o] } = await c.query(
      `INSERT INTO orders(order_number, user_id, idempotency_key, subtotal, discount_total, delivery_fee, tax_total, grand_total,
         coupon_id, delivery_zone_id, shipping_address, customer_name, customer_phone, delivery_notes, payment_method)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING id`,
      [orderNumber(), user.id, key, fromSantim(p.subtotal), fromSantim(p.discount), fromSantim(p.fee), fromSantim(p.tax), fromSantim(p.grand),
        p.coupon?.id || null, p.zone.id, shipping, addr.full_name, addr.phone, body.notes ? String(body.notes).slice(0, 300) : null, method]);
    // split by store
    const byStore = new Map();
    for (const l of lines) byStore.set(l.store_id, [...(byStore.get(l.store_id) || []), l]);
    for (const [storeId, sl] of byStore) {
      const sub = sl.reduce((s, l) => s + l.line_total_santim, 0);
      const { rows: [so] } = await c.query('INSERT INTO seller_orders(order_id, store_id, subtotal) VALUES ($1,$2,$3) RETURNING id', [o.id, storeId, fromSantim(sub)]);
      await c.query('INSERT INTO order_status_history(seller_order_id, to_status, changed_by, note) VALUES ($1,$2,$3,$4)', [so.id, 'pending', user.id, 'Order placed']);
      for (const l of sl) {
        await c.query(
          `INSERT INTO order_items(seller_order_id, variant_id, product_id, store_id, product_name_snapshot, variant_label_snapshot, sku_snapshot, unit_price, quantity, line_total)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [so.id, l.variant_id, l.product_id, storeId, l.name, label(l.option_values), l.sku, l.unit_price, l.quantity, fromSantim(l.line_total_santim)]);
        await c.query('UPDATE products SET sold_count = sold_count + $2 WHERE id = $1', [l.product_id, l.quantity]);
      }
      const { rows: [owner] } = await c.query('SELECT sp.user_id FROM stores st JOIN seller_profiles sp ON sp.id = st.seller_profile_id WHERE st.id = $1', [storeId]);
      await notify(c, owner.user_id, 'new_order', { sellerOrderId: so.id });
    }
    if (p.coupon) {
      await c.query('INSERT INTO coupon_usages(coupon_id, user_id, order_id, discount_amount) VALUES ($1,$2,$3,$4)', [p.coupon.id, user.id, o.id, fromSantim(p.discount)]);
      await c.query('UPDATE coupons SET used_count = used_count + 1 WHERE id = $1', [p.coupon.id]);
    }
    await c.query('INSERT INTO payments(order_id, provider, amount, status) VALUES ($1,$2,$3,$4)', [o.id, method, fromSantim(p.grand), 'pending']);
    await c.query('UPDATE orders SET status = $2 WHERE id = $1', [o.id, 'pending']);
    await c.query('DELETE FROM cart_items WHERE cart_id = $1', [await cartId(c, user.id)]);
    return o.id;
  });
  return getOrder(user.id, orderId, lang);
}

async function getOrder(userId, id, lang) {
  const { rows: [o] } = await query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!o) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
  return hydrate(o);
}
async function hydrate(o) {
  const { rows: packages } = await query(
    `SELECT so.id, so.status, so.subtotal, st.name AS store_name, st.slug AS store_slug FROM seller_orders so JOIN stores st ON st.id = so.store_id WHERE so.order_id = $1 ORDER BY so.id`, [o.id]);
  for (const pk of packages) {
    pk.items = (await query('SELECT id, product_id, product_name_snapshot AS name, variant_label_snapshot AS variant, unit_price, quantity, line_total FROM order_items WHERE seller_order_id = $1', [pk.id])).rows;
    pk.history = (await query('SELECT from_status, to_status, note, created_at FROM order_status_history WHERE seller_order_id = $1 ORDER BY id', [pk.id])).rows;
  }
  const { rows: [pay] } = await query('SELECT id, provider, status, amount, paid_at FROM payments WHERE order_id = $1 ORDER BY id DESC LIMIT 1', [o.id]);
  return { id: o.id, orderNumber: o.order_number, status: o.status, subtotal: o.subtotal, discountTotal: o.discount_total, deliveryFee: o.delivery_fee,
    taxTotal: o.tax_total, grandTotal: o.grand_total, shippingAddress: o.shipping_address, paymentMethod: o.payment_method, notes: o.delivery_notes,
    createdAt: o.created_at, payment: pay, packages };
}
async function listOrders(userId, { limit, offset }) {
  const { rows } = await query('SELECT id, order_number, status, grand_total, payment_method, created_at FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3', [userId, limit, offset]);
  const { rows: [{ n }] } = await query('SELECT COUNT(*)::int AS n FROM orders WHERE user_id = $1', [userId]);
  return { items: rows, total: n };
}

// Shared by customer cancel, seller cancel, admin override. Restores stock & coupon usage.
async function cancelSellerOrder(c, so, actorId, reason) {
  const { rows: items } = await c.query('SELECT variant_id, quantity, product_id FROM order_items WHERE seller_order_id = $1', [so.id]);
  for (const i of items) {
    if (i.variant_id) await c.query('UPDATE product_variants SET stock_quantity = stock_quantity + $2 WHERE id = $1', [i.variant_id, i.quantity]);
    await c.query('UPDATE products SET sold_count = GREATEST(sold_count - $2, 0) WHERE id = $1', [i.product_id, i.quantity]);
  }
  await c.query('UPDATE seller_orders SET status = $2, cancelled_at = now(), cancel_reason = $3 WHERE id = $1', [so.id, 'cancelled', reason || null]);
  await c.query('INSERT INTO order_status_history(seller_order_id, from_status, to_status, changed_by, note) VALUES ($1,$2,$3,$4,$5)', [so.id, so.status, 'cancelled', actorId, reason || null]);
  const s = await recomputeStatus(c, so.order_id);
  if (s === 'cancelled') {
    const { rows: [u] } = await c.query('SELECT id, coupon_id FROM orders WHERE id = $1', [so.order_id]);
    if (u.coupon_id) { // reverse coupon use
      const r = await c.query('DELETE FROM coupon_usages WHERE order_id = $1', [so.order_id]);
      if (r.rowCount) await c.query('UPDATE coupons SET used_count = GREATEST(used_count - 1, 0) WHERE id = $1', [u.coupon_id]);
    }
    await c.query(`UPDATE payments SET status = CASE WHEN status = 'successful' THEN 'refunded' ELSE 'failed' END, failure_reason = 'order cancelled' WHERE order_id = $1 AND status IN ('pending','successful')`, [so.order_id]);
  }
}
async function customerCancel(userId, orderId) {
  return withTransaction(async (c) => {
    const { rows: [o] } = await c.query('SELECT id FROM orders WHERE id = $1 AND user_id = $2 FOR UPDATE', [orderId, userId]);
    if (!o) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
    const { rows: sos } = await c.query('SELECT * FROM seller_orders WHERE order_id = $1 FOR UPDATE', [o.id]);
    if (sos.some((s) => ['shipped', 'out_for_delivery', 'delivered'].includes(s.status))) throw new ApiError(409, 'CANNOT_CANCEL', 'Order already shipped');
    for (const so of sos) if (so.status !== 'cancelled') await cancelSellerOrder(c, so, userId, 'Cancelled by customer');
  });
}
async function changeStatus(soId, to, actor, note, storeId /* null for admin */) {
  return withTransaction(async (c) => {
    const { rows: [so] } = await c.query(`SELECT * FROM seller_orders WHERE id = $1 ${storeId ? 'AND store_id = $2' : ''} FOR UPDATE`, storeId ? [soId, storeId] : [soId]);
    if (!so) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
    if (!(TRANSITIONS[so.status] || []).includes(to)) throw new ApiError(409, 'INVALID_TRANSITION', `Cannot go from ${so.status} to ${to}`);
    if (to === 'cancelled') { await cancelSellerOrder(c, so, actor.id, note); return; }
    const col = { confirmed: 'confirmed_at', shipped: 'shipped_at', delivered: 'delivered_at' }[to];
    await c.query(`UPDATE seller_orders SET status = $2 ${col ? `, ${col} = now()` : ''} WHERE id = $1`, [soId, to]);
    await c.query('INSERT INTO order_status_history(seller_order_id, from_status, to_status, changed_by, note) VALUES ($1,$2,$3,$4,$5)', [soId, so.status, to, actor.id, note || null]);
    const s = await recomputeStatus(c, so.order_id);
    const { rows: [o] } = await c.query('SELECT user_id, payment_method FROM orders WHERE id = $1', [so.order_id]);
    await notify(c, o.user_id, 'order_status', { orderId: so.order_id, status: to });
    // COD: cash is collected on delivery -> payment becomes successful only when every active package is delivered
    if (s === 'delivered' && o.payment_method === 'cod') {
      const r = await c.query(`UPDATE payments SET status = 'successful', paid_at = now() WHERE order_id = $1 AND provider = 'cod' AND status = 'pending' RETURNING id`, [so.order_id]);
      if (r.rows[0]) await c.query(`INSERT INTO payment_events(payment_id, provider, provider_event_id, event_type, signature_verified, payload) VALUES ($1,'cod',$2,'cod_collected',true,$3)`, [r.rows[0].id, `cod-${so.order_id}`, { by: actor.id }]);
    }
  });
}

// ---- mock provider: sandbox only, goes through the same signed-callback path as a real one ----
const sign = (secret, body) => crypto.createHmac('sha256', secret).update(body).digest('hex');
async function handlePaymentCallback({ provider, eventId, paymentId, outcome, amount }, verified) {
  if (!verified) throw new ApiError(401, 'BAD_SIGNATURE', 'Invalid signature');
  return withTransaction(async (c) => {
    const { rows: [pay] } = await c.query('SELECT * FROM payments WHERE id = $1 AND provider = $2 FOR UPDATE', [paymentId, provider]);
    if (!pay) throw new ApiError(404, 'NOT_FOUND', 'Payment not found');
    const ins = await c.query(`INSERT INTO payment_events(payment_id, provider, provider_event_id, event_type, signature_verified, payload)
      VALUES ($1,$2,$3,$4,true,$5) ON CONFLICT (provider, provider_event_id) DO NOTHING RETURNING id`, [pay.id, provider, eventId, outcome, { amount }]);
    if (!ins.rowCount) return { replay: true }; // idempotent
    if (toSantim(amount) !== toSantim(pay.amount)) throw new ApiError(422, 'AMOUNT_MISMATCH', 'Amount mismatch');
    if (pay.status !== 'pending') return { ignored: true };
    if (outcome === 'success') await c.query(`UPDATE payments SET status='successful', paid_at=now() WHERE id=$1`, [pay.id]);
    else await c.query(`UPDATE payments SET status='failed', failure_reason='provider declined' WHERE id=$1`, [pay.id]);
    return { ok: true };
  });
}
module.exports = { checkout, getOrder, listOrders, customerCancel, changeStatus, TRANSITIONS, deriveStatus, handlePaymentCallback, sign, hydrate };
