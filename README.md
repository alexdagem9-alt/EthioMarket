# Ethio Market — ኢትዮ ማርኬት

Bilingual (English / Amharic) multi-vendor Ethiopian marketplace built with **React + Vite + Tailwind CSS**, **Node.js + Express**, and **PostgreSQL (`pg`, raw SQL)** with JWT cookies, role-based access control, multi-seller checkout, seller image uploads, and admin moderation.

> **Tagline:** Shop Local. Support Ethiopia.

## Quick Start

```bash
# 1. Create databases (PostgreSQL 14+)
createdb ethio_market && createdb ethio_market_test

# 2. Install dependencies
cd backend && npm install
cd ../frontend && npm install

# 3. Configure environment
cd ../backend && cp .env.example .env   # edit DATABASE_URL, TEST_DATABASE_URL & JWT_ACCESS_SECRET

# 4. Run migrations & seed demo data, then start both API & web
cd ..
npm run setup                           # runs 001_schema.sql + 002_media_and_catalog.sql + seed
npm run dev                             # API http://localhost:4000 | Web http://localhost:5173
```

Run integration tests:
```bash
npm test                                # runs 28 Vitest + Supertest integration tests
```

### Demo Accounts (Password: `Passw0rd!`)
- **Admin**: `admin@ethiomarket.test`
- **Customer**: `customer@ethiomarket.test`
- **Sellers**: `seller1@ethiomarket.test` through `seller5@ethiomarket.test`
- **Coupons**: `WELCOME10` (10% off, min 500 ETB, once per user), `FREESHIP`

## Implemented Features
- **Auth & RBAC**: Email or Ethiopian phone login, `bcrypt` (cost 12), `httpOnly` access + rotating refresh cookies with reuse revocation, immediate suspension enforcement, CSRF header protection, and rate limiting.
- **Photography & Media**: Curated local photography across hero, promotional banners, 12 category banners, 5 store banners, and 25 products (34 product/gallery photos), multi-image product gallery, and seller image uploads (`POST /api/seller/uploads` with `multer` magic-byte JPEG/PNG/WebP validation).
- **Catalogue & Discovery**: Bilingual products and categories (English / Amharic with Ethiopic self-hosted fonts via `@fontsource`), variants with variant-level stock, PostgreSQL `pg_trgm` search, category/price/rating/availability filters, sorting, wishlist, and pagination.
- **Shopping & Multi-Seller Checkout**: Persistent server-side cart, delivery zones across Ethiopia, coupon validation, atomic single-transaction checkout (`orders -> seller_orders -> order_items`) with `Idempotency-Key`, price/name snapshots, forward-only fulfillment transitions, and stock/coupon restoration on cancellation.
- **Payments Architecture**: Cash on Delivery (marked paid on delivery) and sandbox mock payment flow with HMAC callback verification; Telebirr / CBE Birr provider metadata endpoints prepared for official merchant credentials (never faked).
- **Customer, Seller & Admin Portals**: Customer account, address book, order history/tracking, and verified reviews; Seller application, inventory/gallery management, order fulfillment, and analytics; Admin seller/product moderation, categories, delivery zones, coupons, reviews, platform settings, and audit logs.
