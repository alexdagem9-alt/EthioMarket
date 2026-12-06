const { request, app, H, login, post } = require('./helpers');
const { query } = require('../src/database/query');

describe('auth & access control', () => {
  it('registers with a phone number and normalises it; role cannot be injected', async () => {
    const a = request.agent(app);
    const r = await post(a, '/api/auth/register', { fullName: 'Test User', phone: '0922334455', password: 'Str0ngPass!', role: 'admin' });
    expect(r.status).toBe(201);
    expect(r.body.data.role).toBe('customer');
    expect(r.body.data.phone).toBe('+251922334455');
    expect((await a.get('/api/auth/me')).status).toBe(200);
  });
  it('rejects weak passwords and bad phones with 422', async () => {
    const a = request.agent(app);
    expect((await post(a, '/api/auth/register', { fullName: 'X Y', email: 'x@y.com', password: 'password' })).status).toBe(422);
    expect((await post(a, '/api/auth/register', { fullName: 'X Y', phone: '12345', password: 'Str0ngPass!' })).status).toBe(422);
  });
  it('wrong password -> 401, unknown user -> 401 (same code)', async () => {
    const a = request.agent(app);
    const r1 = await post(a, '/api/auth/login', { identifier: 'customer@ethiomarket.test', password: 'nope-nope' });
    const r2 = await post(a, '/api/auth/login', { identifier: 'ghost@ethiomarket.test', password: 'nope-nope' });
    expect(r1.status).toBe(401); expect(r2.body.error.code).toBe(r1.body.error.code);
  });
  it('blocks state-changing requests without the custom header (CSRF)', async () => {
    const r = await request(app).post('/api/auth/login').send({ identifier: 'a@b.com', password: 'x' });
    expect(r.status).toBe(403); expect(r.body.error.code).toBe('CSRF_BLOCKED');
  });
  it('customer cannot call admin or seller routes (403); anonymous gets 401', async () => {
    const c = await login('customer@ethiomarket.test');
    expect((await c.get('/api/admin/dashboard')).status).toBe(403);
    expect((await c.get('/api/seller/dashboard')).status).toBe(403);
    expect((await request(app).get('/api/cart')).status).toBe(401);
  });
  it('refresh rotates tokens and reuse of an old token revokes the family', async () => {
    const a = request.agent(app);
    await post(a, '/api/auth/login', { identifier: 'customer@ethiomarket.test', password: 'Passw0rd!' });
    const res = await a.post('/api/auth/refresh').set(H);
    expect(res.status).toBe(200);
    const old = (await post(request(app), '/api/auth/login', { identifier: 'customer@ethiomarket.test', password: 'Passw0rd!' })).headers['set-cookie'].find((c) => c.startsWith('em_rt'));
    const first = await request(app).post('/api/auth/refresh').set(H).set('Cookie', old.split(';')[0]);
    expect(first.status).toBe(200);
    const replay = await request(app).post('/api/auth/refresh').set(H).set('Cookie', old.split(';')[0]);
    expect(replay.status).toBe(401);
    const newer = first.headers['set-cookie'].find((c) => c.startsWith('em_rt')).split(';')[0];
    expect((await request(app).post('/api/auth/refresh').set(H).set('Cookie', newer)).status).toBe(401); // family revoked
  });
  it('refresh clears stale cookies when refresh token is invalid or missing', async () => {
    const r = await request(app).post('/api/auth/refresh').set(H).set('Cookie', ['em_at=expired.jwt.val', 'em_rt=invalid-rt']);
    expect(r.status).toBe(401);
    const cookies = r.headers['set-cookie'] || [];
    expect(cookies.some((c) => c.startsWith('em_at=;'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('em_rt=;'))).toBe(true);
  });
  it('changePassword rejects passwords exceeding 100 characters', async () => {
    const u = request.agent(app);
    await post(u, '/api/auth/register', { fullName: 'Pw Max', email: 'pwmax@example.com', password: 'Str0ngPass!' });
    const r = await post(u, '/api/auth/change-password', { currentPassword: 'Str0ngPass!', newPassword: 'A'.repeat(101) });
    expect(r.status).toBe(422);
  });
  it('suspended users are blocked immediately', async () => {
    const admin = await login('admin@ethiomarket.test');
    const u = await post(request.agent(app), '/api/auth/register', { fullName: 'To Suspend', email: 'susp@example.com', password: 'Str0ngPass!' });
    const victim = request.agent(app); await post(victim, '/api/auth/login', { identifier: 'susp@example.com', password: 'Str0ngPass!' });
    expect((await post(admin, `/api/admin/users/${u.body.data.id}/suspend`, { reason: 'test suspension' })).status).toBe(200);
    expect((await victim.get('/api/auth/me')).status).toBe(403);
  });
});
describe('catalogue', () => {
  it('lists, filters, sorts and paginates; searches Amharic', async () => {
    const r = await request(app).get('/api/products?limit=5&sort=price_asc');
    expect(r.status).toBe(200); expect(r.body.data.length).toBe(5); expect(r.body.meta.total).toBeGreaterThan(10);
    const prices = r.body.data.map((p) => Number(p.price)); expect(prices).toEqual([...prices].sort((a, b) => a - b));
    const am = await request(app).get('/api/products').query({ q: 'ጀበና', lang: 'am' });
    expect(am.body.data.length).toBeGreaterThan(0); expect(am.body.data[0].name).toContain('ጀበና');
    const amFromEn = await request(app).get('/api/products').query({ q: 'ጀበና', lang: 'en' });
    expect(amFromEn.body.data.length).toBeGreaterThan(0);
    expect((await request(app).get('/api/products?sort=price;DROP TABLE users')).status).toBe(200); // whitelist: falls back
  });
  it('invalid ids give 404, not a DB error', async () => {
    expect((await request(app).get('/api/products/abc-not-real')).status).toBe(404);
    expect((await request(app).get('/api/products/999999/reviews')).status).toBe(200);
    expect((await request(app).get('/api/products/-5/reviews')).status).toBe(404);
  });
});
