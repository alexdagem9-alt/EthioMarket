const fs = require('node:fs');
const path = require('node:path');
const { request, app, H, login, post, put } = require('./helpers');
const { UPLOADS_ROOT } = require('../src/middleware/upload');

const uploadedFiles = [];
afterAll(() => {
  for (const rel of uploadedFiles) {
    const abs = path.join(UPLOADS_ROOT, rel.replace(/^\/api\/uploads\//, ''));
    if (fs.existsSync(abs)) fs.unlinkSync(abs);
  }
});

describe('media uploads, multi-image products, home & provider metadata', () => {
  it('uploads valid JPEG images for approved sellers and rejects invalid files', async () => {
    const seller = await login('seller1@ethiomarket.test');
    const cust = await login('customer@ethiomarket.test');

    // Customer cannot upload
    const forbid = await cust.post('/api/seller/uploads').set(H).attach('images', Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Array(16).fill(0)]), 'test.jpg');
    expect(forbid.status).toBe(403);

    // Invalid file magic bytes rejected
    const bad = await seller.post('/api/seller/uploads').set(H).attach('images', Buffer.from('not-an-image-bytes-here'), 'evil.jpg');
    expect(bad.status).toBe(422);
    expect(bad.body.error.code).toBe('INVALID_IMAGE');

    // Valid JPEG bytes accepted and served back statically
    const tinyJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0]);
    const ok = await seller.post('/api/seller/uploads').set(H).attach('images', tinyJpg, 'sample.jpg');
    expect(ok.status).toBe(201);
    expect(ok.body.data.files).toHaveLength(1);
    const url = ok.body.data.files[0].url;
    uploadedFiles.push(url);
    expect(url.startsWith('/api/uploads/products/')).toBe(true);
    const fetched = await request(app).get(url);
    expect(fetched.status).toBe(200);

    // Mixed valid + invalid batch leaves zero orphan files on disk
    const before = fs.readdirSync(path.join(UPLOADS_ROOT, 'products')).length;
    const mixed = await seller.post('/api/seller/uploads').set(H)
      .attach('images', tinyJpg, 'good.jpg')
      .attach('images', Buffer.from('evil-payload-bytes'), 'bad.jpg');
    expect(mixed.status).toBe(422);
    expect(fs.readdirSync(path.join(UPLOADS_ROOT, 'products')).length).toBe(before);
  });

  it('creates and updates a product with multiple gallery images and imageFit', async () => {
    const seller = await login('seller5@ethiomarket.test');
    const admin = await login('admin@ethiomarket.test');

    const created = await post(seller, '/api/products', {
      nameEn: 'USB-C Monitor Hub',
      nameAm: 'ዩኤስቢ-ሲ ሀብ',
      categoryId: 11,
      basePrice: 1200,
      stock: 15,
      imageFit: 'contain',
      images: ['/images/products/solar-power-bank-20000mah.jpg', '/images/products/compact-bluetooth-speaker.jpg'],
      publish: true,
    });
    expect(created.status).toBe(201);
    await post(admin, `/api/admin/products/${created.body.data.id}/approve`, {});

    const detail = await request(app).get(`/api/products/${created.body.data.slug}`);
    expect(detail.status).toBe(200);
    expect(detail.body.data.image_fit).toBe('contain');
    expect(detail.body.data.images).toHaveLength(2);

    const upd = await put(seller, `/api/products/${created.body.data.id}/images`, {
      images: ['/images/products/compact-bluetooth-speaker.jpg'],
    });
    expect(upd.status).toBe(200);
    expect(upd.body.data).toHaveLength(1);
  });

  it('exposes enriched home sections, payment provider statuses, and admin review listing', async () => {
    const home = await request(app).get('/api/home');
    expect(home.status).toBe(200);
    expect(home.body.data.categories.length).toBeGreaterThanOrEqual(12);
    expect(home.body.data.trending.length).toBeGreaterThan(0);
    expect(home.body.data.localShowcase.length).toBeGreaterThan(0);
    expect(home.body.data.featuredReviews.length).toBeGreaterThan(0);
    expect(home.body.data.announcement).toBeTruthy();

    const providers = await request(app).get('/api/payments/providers');
    expect(providers.status).toBe(200);
    const telebirr = providers.body.data.find((p) => p.id === 'telebirr');
    expect(telebirr.enabled).toBe(false);
    expect(telebirr.requiresMerchantCredentials).toBe(true);

    const admin = await login('admin@ethiomarket.test');
    const reviews = await admin.get('/api/admin/reviews');
    expect(reviews.status).toBe(200);
    expect(reviews.body.data.length).toBeGreaterThan(0);

    // Admin validation guards
    expect((await post(admin, '/api/admin/coupons', { code: 'BADPCT', type: 'percent', value: 150 })).status).toBe(422);
    expect((await put(admin, '/api/admin/settings', { tax_rate: -1 })).status).toBe(422);
    expect((await put(admin, '/api/admin/settings', { product_moderation_enabled: 'not-bool' })).status).toBe(422);
    expect((await post(admin, '/api/admin/banners', { titleEn: 'XSS Test', linkUrl: 'javascript:alert(1)' })).status).toBe(422);
  });
});
