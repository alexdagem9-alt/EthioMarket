const { request, app, H, login, post, put, del, key, ADDR } = require('./helpers');
const crypto = require('crypto');
const { query } = require('../src/database/query');

const variantOf = async (slug) => (await query('SELECT v.id, v.stock_quantity FROM product_variants v JOIN products p ON p.id = v.product_id WHERE p.slug = $1', [slug])).rows[0];
const stockOf = async (id) => (await query('SELECT stock_quantity FROM product_variants WHERE id = $1', [id])).rows[0].stock_quantity;
async function newCustomer(tag) {
  const a = request.agent(app);
  await post(a, '/api/auth/register', { fullName: `Shopper ${tag}`, email: `${tag}@shop.test`, password: 'Str0ngPass!' });
  return a;
}
const clearCart = (id) => query('DELETE FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id = $1)', [id]);

describe('checkout', () => {
  it('multi-seller order: ignores client prices, splits per store, decrements stock, clears cart', async () => {
    const a = await newCustomer('multi');
    const coffee = await variantOf('roasted-coffee-beans-500g'); const spice = await variantOf('berbere-spice-blend-250g');
    await post(a, '/api/cart/items', { variantId: coffee.id, quantity: 2 });
    await post(a, '/api/cart/items', { variantId: spice.id, quantity: 1 });
    const r = await post(a, '/api/orders', { address: ADDR, paymentMethod: 'cod', total: 1, grandTotal: '0.01', items: [{ price: 1 }] }, { 'Idempotency-Key': key() });
    expect(r.status).toBe(201);
    const o = r.body.data;
    expect(o.packages).toHaveLength(2);
    expect(o.subtotal).toBe('940.00'); // 2 x 380 (sale) + 180 — server-computed
    expect(o.deliveryFee).toBe('80.00'); // Addis zone, below free threshold
    expect(o.grandTotal).toBe('1020.00');
    expect(o.status).toBe('pending'); expect(o.payment.status).toBe('pending');
    expect(await stockOf(coffee.id)).toBe(coffee.stock_quantity - 2);
    expect((await a.get('/api/cart')).body.data.items).toHaveLength(0);
  });
  it('duplicate submit with the same Idempotency-Key returns the same order and takes stock once', async () => {
    const a = await newCustomer('idem'); const v = await variantOf('mitmita-chili-powder-100g'); const k = key();
    await post(a, '/api/cart/items', { variantId: v.id, quantity: 1 });
    const r1 = await post(a, '/api/orders', { address: ADDR, paymentMethod: 'cod' }, { 'Idempotency-Key': k });
    const r2 = await post(a, '/api/orders', { address: ADDR, paymentMethod: 'cod' }, { 'Idempotency-Key': k });
    expect(r1.status).toBe(201); expect(r2.body.data.id).toBe(r1.body.data.id);
    expect(await stockOf(v.id)).toBe(v.stock_quantity - 1);
  });
  it('requires an Idempotency-Key and a non-empty cart', async () => {
    const a = await newCustomer('nokey');
    expect((await post(a, '/api/orders', { address: ADDR, paymentMethod: 'cod' })).body.error.code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect((await post(a, '/api/orders', { address: ADDR, paymentMethod: 'cod' }, { 'Idempotency-Key': key() })).body.error.code).toBe('CART_EMPTY');
  });
  it('last unit race: exactly one of two concurrent checkouts wins and stock never goes negative', async () => {
    const v = await variantOf('silver-cross-pendant');
    await query('UPDATE product_variants SET stock_quantity = 1 WHERE id = $1', [v.id]);
    const [a, b] = await Promise.all([newCustomer('raceA'), newCustomer('raceB')]);
    await post(a, '/api/cart/items', { variantId: v.id, quantity: 1 }); await post(b, '/api/cart/items', { variantId: v.id, quantity: 1 });
    const rs = await Promise.all([post(a, '/api/orders', { address: ADDR, paymentMethod: 'cod' }, { 'Idempotency-Key': key() }), post(b, '/api/orders', { address: ADDR, paymentMethod: 'cod' }, { 'Idempotency-Key': key() })]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(rs.find((r) => r.status === 409).body.error.code).toBe('INSUFFICIENT_STOCK');
    expect(await stockOf(v.id)).toBe(0);
  });
  it('failed checkout rolls back stock (unserviceable region)', async () => {
    const a = await newCustomer('rollback'); const v = await variantOf('wooden-serving-tray');
    await post(a, '/api/cart/items', { variantId: v.id, quantity: 2 });
    const r = await post(a, '/api/orders', { address: { ...ADDR, region: 'Atlantis' }, paymentMethod: 'cod' }, { 'Idempotency-Key': key() });
    expect(r.status).toBe(422); expect(r.body.error.code).toBe('DELIVERY_UNAVAILABLE');
    expect(await stockOf(v.id)).toBe(v.stock_quantity);
  });
  it('coupon: applied once per user, usage limit respected, reversed on cancel; cancel restores stock', async () => {
    const a = await newCustomer('coupon'); const v = await variantOf('cotton-netela-scarf');
    await post(a, '/api/cart/items', { variantId: v.id, quantity: 1 });
    const o1 = await post(a, '/api/orders', { address: ADDR, paymentMethod: 'cod', couponCode: 'welcome10' }, { 'Idempotency-Key': key() });
    expect(o1.status).toBe(201); expect(o1.body.data.discountTotal).toBe('65.00');
    await post(a, '/api/cart/items', { variantId: v.id, quantity: 1 });
    const o2 = await post(a, '/api/orders', { address: ADDR, paymentMethod: 'cod', couponCode: 'WELCOME10' }, { 'Idempotency-Key': key() });
    expect(o2.body.error.code).toBe('COUPON_INVALID');
    const afterO1 = await stockOf(v.id);
    const c = await post(a, `/api/orders/${o1.body.data.id}/cancel`, {});
    expect(c.status).toBe(200); expect(c.body.data.status).toBe('cancelled');
    expect(await stockOf(v.id)).toBe(afterO1 + 1);
    expect((await query("SELECT used_count FROM coupons WHERE code = 'WELCOME10'")).rows[0].used_count).toBe(0);
  });
  it("users cannot read or cancel someone else's order (404)", async () => {
    const owner = await newCustomer('owner'); const other = await newCustomer('other'); const v = await variantOf('ethiopian-cookbook');
    await post(owner, '/api/cart/items', { variantId: v.id, quantity: 1 });
    const o = (await post(owner, '/api/orders', { address: ADDR, paymentMethod: 'cod' }, { 'Idempotency-Key': key() })).body.data;
    expect((await other.get(`/api/orders/${o.id}`)).status).toBe(404);
    expect((await post(other, `/api/orders/${o.id}/cancel`, {})).status).toBe(404);
  });
  it('rejects negative / oversized quantities', async () => {
    const a = await newCustomer('qty'); const v = await variantOf('leather-sandals');
    expect((await post(a, '/api/cart/items', { variantId: v.id, quantity: -1 })).status).toBe(422);
    expect((await post(a, '/api/cart/items', { variantId: v.id, quantity: 500 })).status).toBe(422);
    expect((await post(a, '/api/cart/items', { variantId: v.id, quantity: 99 })).body.error.code).toBe('INSUFFICIENT_STOCK');
  });
  it('validates FREESHIP coupon against selected region delivery fee', async () => {
    const a = await newCustomer('freeship');
    const v = await variantOf('silver-cross-pendant'); // 1250 ETB (> 1000 min, < 1500 Addis free threshold)
    await query('UPDATE product_variants SET stock_quantity = 5 WHERE id = $1', [v.id]);
    await post(a, '/api/cart/items', { variantId: v.id, quantity: 1 });
    const res = await post(a, '/api/coupons/validate', { code: 'FREESHIP', region: 'Addis Ababa', city: 'Addis Ababa' });
    expect(res.status).toBe(200);
    expect(res.body.data.type).toBe('free_delivery');
    expect(res.body.data.discount).toBe('80.00');
  });
});

describe('fulfilment, COD and reviews', () => {
  it('seller moves status forward only; other sellers get 404; COD becomes paid only after delivery; delivered buyers can review', async () => {
    const a = await newCustomer('cod'); const v = await variantOf('wild-forest-honey-1kg');
    await post(a, '/api/cart/items', { variantId: v.id, quantity: 1 });
    const o = (await post(a, '/api/orders', { address: ADDR, paymentMethod: 'cod' }, { 'Idempotency-Key': key() })).body.data;
    const so = o.packages[0].id;
    const owner = await login('seller2@ethiomarket.test'); const stranger = await login('seller1@ethiomarket.test');
    expect((await post(stranger, `/api/seller/orders/${so}/status`, { status: 'confirmed' })).status).toBe(404);
    expect((await stranger.get(`/api/seller/orders/${so}`)).status).toBe(404);
    expect((await post(owner, `/api/seller/orders/${so}/status`, { status: 'delivered' })).body.error.code).toBe('INVALID_TRANSITION');
    for (const s of ['confirmed', 'processing', 'shipped', 'out_for_delivery']) expect((await post(owner, `/api/seller/orders/${so}/status`, { status: s })).status).toBe(200);
    expect((await a.get(`/api/orders/${o.id}`)).body.data.payment.status).toBe('pending');
    expect((await post(a, `/api/orders/${o.id}/cancel`, {})).body.error.code).toBe('CANNOT_CANCEL');
    expect((await post(owner, `/api/seller/orders/${so}/status`, { status: 'delivered' })).status).toBe(200);
    const done = (await a.get(`/api/orders/${o.id}`)).body.data;
    expect(done.status).toBe('delivered'); expect(done.payment.status).toBe('successful');
    const pid = (await query('SELECT id FROM products WHERE slug = $1', ['wild-forest-honey-1kg'])).rows[0].id;
    expect((await post(a, `/api/products/${pid}/reviews`, { rating: 5, title: 'Good' })).status).toBe(201);
    expect((await post(a, `/api/products/${pid}/reviews`, { rating: 4 })).status).toBe(409);
    const nobuy = await newCustomer('nobuy');
    expect((await post(nobuy, `/api/products/${pid}/reviews`, { rating: 5 })).status).toBe(403);
    expect(Number((await request(app).get(`/api/products/${pid}`)).body.data.rating_count)).toBe(1);
  });
});

describe('payments', () => {
  const secret = 'dev-only-secret';
  it('forged, replayed and wrong-amount callbacks cannot mark a mock payment paid', async () => {
    const a = await newCustomer('pay'); const v = await variantOf('berbere-spice-blend-250g');
    await post(a, '/api/cart/items', { variantId: v.id, quantity: 1 });
    const o = (await post(a, '/api/orders', { address: ADDR, paymentMethod: 'mock' }, { 'Idempotency-Key': key() })).body.data;
    const body = JSON.stringify({ eventId: 'evt-1', paymentId: o.payment.id, outcome: 'success', amount: o.grandTotal });
    const sig = (s) => crypto.createHmac('sha256', s).update(body).digest('hex');
    const send = (s, b = body) => request(app).post('/api/payments/webhook/mock').set('Content-Type', 'application/json').set('X-Signature', s).send(b);
    expect((await send('deadbeef')).status).toBe(401);                                  // forged
    expect((await send('\u00e9'.repeat(64))).status).toBe(401);                          // 64-char multi-byte UTF-8 signature
    expect((await send(sig('wrong-secret'))).status).toBe(401);
    const badId = JSON.stringify({ eventId: 'evt-badid', paymentId: 'abc', outcome: 'success', amount: o.grandTotal });
    expect((await send(crypto.createHmac('sha256', secret).update(badId).digest('hex'), badId)).status).toBe(422);
    const bad = JSON.stringify({ eventId: 'evt-2', paymentId: o.payment.id, outcome: 'success', amount: '1.00' });
    expect((await send(crypto.createHmac('sha256', secret).update(bad).digest('hex'), bad)).body.error.code).toBe('AMOUNT_MISMATCH');
    expect((await a.get(`/api/orders/${o.id}`)).body.data.payment.status).toBe('pending');
    expect((await send(sig(secret))).status).toBe(200);                                  // genuine
    expect((await send(sig(secret))).body.data.replay).toBe(true);                        // replay ignored
    expect((await a.get(`/api/orders/${o.id}`)).body.data.payment.status).toBe('successful');
  });
});

describe('seller & admin permissions', () => {
  it('seller A cannot edit, delete or restock seller B product (404); creating forces own store', async () => {
    const A = await login('seller1@ethiomarket.test');
    const bProd = (await query("SELECT p.id FROM products p JOIN stores s ON s.id = p.store_id WHERE s.slug = 'addis-pantry' LIMIT 1")).rows[0].id;
    const body = { nameEn: 'Hacked', basePrice: 1, categoryId: 1, stock: 1 };
    expect((await put(A, `/api/products/${bProd}`, body)).status).toBe(404);
    expect((await del(A, `/api/products/${bProd}`)).status).toBe(404);
    expect((await put(A, `/api/products/${bProd}/variants`, { variants: [] })).status).toBe(404);
    const created = await post(A, '/api/products', { ...body, nameEn: 'Test Coffee Item', basePrice: 100, storeId: 999, publish: true });
    expect(created.status).toBe(201); expect(created.body.data.status).toBe('pending_review'); // moderation on
    expect((await post(A, '/api/products', { ...body, basePrice: -5 })).status).toBe(422);
    expect((await put(A, `/api/products/${created.body.data.id}`, { ...body, categoryId: 999999 })).status).toBe(422);
    expect((await request(app).get(`/api/products/${created.body.data.slug}`)).status).toBe(404); // hidden until approved
    const admin = await login('admin@ethiomarket.test');
    expect((await post(admin, `/api/admin/products/${created.body.data.id}/approve`, {})).status).toBe(200);
    expect((await request(app).get(`/api/products/${created.body.data.slug}`)).status).toBe(200);
    expect((await query("SELECT 1 FROM audit_logs WHERE action = 'product.approve'")).rowCount).toBe(1);
  });
  it('unapproved/suspended seller profile cannot delete products even with seller role', async () => {
    const u = request.agent(app);
    await post(u, '/api/auth/register', { fullName: 'Susp Seller', email: 'suspseller@shop.test', password: 'Str0ngPass!' });
    await post(u, '/api/seller/apply', { businessName: 'Temp Shop', region: 'Oromia', city: 'Adama' });
    const admin = await login('admin@ethiomarket.test');
    const sp = (await admin.get('/api/admin/sellers?status=pending')).body.data.find((s) => s.business_name === 'Temp Shop');
    await post(admin, `/api/admin/sellers/${sp.id}/approve`, {});
    const created = await post(u, '/api/products', { nameEn: 'Temp Item', basePrice: 50, categoryId: 1, stock: 3 });
    expect(created.status).toBe(201);
    await query("UPDATE seller_profiles SET status = 'suspended' WHERE id = $1", [sp.id]);
    expect((await del(u, `/api/products/${created.body.data.id}`)).status).toBe(404);
  });
  it('seller application -> pending seller blocked -> admin approves -> can sell', async () => {
    const u = request.agent(app); await post(u, '/api/auth/register', { fullName: 'New Seller', email: 'newseller@shop.test', password: 'Str0ngPass!' });
    expect((await post(u, '/api/seller/apply', { businessName: 'Fresh Hands', region: 'Oromia', city: 'Adama' })).status).toBe(201);
    expect((await u.get('/api/seller/dashboard')).status).toBe(403);
    const admin = await login('admin@ethiomarket.test');
    const sp = (await admin.get('/api/admin/sellers?status=pending')).body.data.find((s) => s.business_name === 'Fresh Hands');
    expect((await post(admin, `/api/admin/sellers/${sp.id}/approve`, {})).status).toBe(200);
    expect((await u.get('/api/seller/dashboard')).status).toBe(200);
  });
});
