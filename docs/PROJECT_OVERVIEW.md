# ETHIO MARKET — ኢትዮ ማርኬት
## Project Overview (Phase 1 · Planning)

> Status: **Phase 1 – awaiting approval.** No application code exists yet. This document is the single place to see what we are building, what is missing from the brief, and which decisions need your sign-off.

---

## 1. What we are building

A bilingual (Amharic / English) multi-vendor marketplace for Ethiopian products, priced in ETB, with three roles:

| Role | Core job |
|---|---|
| **Customer** | Browse, search, cart, checkout (COD + mock online), track orders, review, wishlist |
| **Seller** | Apply → get approved → run a store: products, stock, fulfil orders, see own analytics |
| **Admin** | Approve sellers/products, manage catalogue, orders, payments, delivery zones, coupons, banners, reports, suspensions |

Tagline: *Discover Ethiopia. Shop Local.* / *ኢትዮጵያን ያግኙ። የአካባቢዎን ይደግፉ።*

**Stack (fixed by the brief):** React + Vite + Tailwind · Node + Express · PostgreSQL via `pg` with **raw SQL only (no ORM)** · JWT + bcrypt.

**Two additions to the brief (need approval, see §6):** i18next for translations, and Three.js (react-three-fiber) for the 3D layer described in `DESIGN_DIRECTION.md`.

---

## 2. Requirement analysis — gaps and clarifications

I read the whole brief. It is thorough, but these things are missing or in tension, and each one affects the schema or API, so I am resolving them now rather than discovering them in Phase 5.

### 2.1 Multi-seller orders (biggest gap)
A cart can contain products from several sellers, but the brief models one `orders` table and says sellers "update fulfilment status". One seller must never change another seller's items.
**Resolution:** `orders` (customer-level: totals, address, payment) → `seller_orders` (one per store: fulfilment status, history) → `order_items`. The customer-facing order status is *derived* from its seller sub-orders. This adds one table (`seller_orders`) plus `order_status_history`.

### 2.2 Delivery fee with multiple sellers
Is the fee per order or per seller package?
**Proposal for MVP:** one fee per order, based on the delivery zone of the address. Per-package fees can come later without schema changes (fee is stored on the order; a `delivery_fee` column on `seller_orders` is reserved).
**→ Decision D4.**

### 2.3 Translations: two sources of truth
The brief asks for a `product_translations` table *and* "separate Amharic and English fields". Both would drift.
**Resolution:** `product_translations(product_id, locale, name, description, specs)` is the only source. Same pattern for categories, delivery zones and banners. English is the required fallback.

### 2.4 Variants and stock
Stock on `products` *and* on `product_variants` creates ambiguity.
**Resolution:** every product has at least one variant (a hidden "default" variant for simple products). **Stock, SKU and optional price override live on the variant only.** Cart items and order items always reference a variant. This removes an entire class of "which stock do I decrement?" bugs.

### 2.5 Auth token strategy
"Secure token handling" is not a strategy. localStorage JWTs are XSS-readable; the brief also says no localStorage as primary store.
**Proposal:** short-lived access JWT (15 min) + rotating refresh token, both in **httpOnly, Secure, SameSite cookies**; refresh tokens stored **hashed** in a `refresh_tokens` table with reuse detection. Needs the frontend and API on the same site in production (`app.` and `api.` subdomains of one domain).
**→ Decision D1.**

### 2.6 Image storage
Render/Netlify-style hosts have ephemeral disks; files saved by multer to disk disappear on redeploy.
**Proposal:** multer in memory → validate (magic bytes, size, type) → resize → upload to object storage (Supabase Storage or Cloudinary). Local disk only in development behind the same interface.
**→ Decision D2.**

### 2.7 Search in Amharic
PostgreSQL has no Amharic stemmer. Full-text with an English config will not work for Amharic.
**Proposal:** `pg_trgm` trigram similarity + `ILIKE` on translated names (works for any script), plus a `simple`-config tsvector for English descriptions. Honest limitation: no Amharic stemming/synonyms in v1.

### 2.8 Money handling
`NUMERIC(12,2)` in Postgres is right, but `pg` returns NUMERIC as **strings**, and JS floats lose precision.
**Resolution:** a tiny `money.js` util: convert to integer santim (×100), do all arithmetic in integers, format at the edge. Totals are computed on the server only and stored on the order.

### 2.9 Ethiopia-specific details the brief does not mention
- **Phone numbers:** accept `+2519XXXXXXXX`, `+2517XXXXXXXX`, `09XXXXXXXX`, `07XXXXXXXX`; normalise to `+251…` before storing.
- **Regions:** Addis Ababa, Dire Dawa, Afar, Amhara, Benishangul-Gumuz, Gambela, Harari, Oromia, Sidama, Somali, South Ethiopia, Central Ethiopia, South West Ethiopia, Tigray. Seeded as reference data; delivery availability per zone is admin-configurable (some regions may be unserviceable).
- **Ethiopian calendar:** many users think in EC dates. Store UTC; display Gregorian by default with an optional EC display in Amharic mode (**→ Decision D7**).
- **Numerals:** use Western digits for prices and phone numbers in both languages (Ge'ez numerals are unreadable to many users in a shopping context).
- **VAT:** I will not hard-code a tax rule. Prices are treated as tax-inclusive with a `tax_rate` in platform settings so it can be changed after you confirm with an accountant.
- **Low bandwidth / mid-range Android:** performance budget is a requirement, not a nicety (see §4).

### 2.10 Checkout safety
The brief asks for duplicate-submission protection: **idempotency key** per checkout attempt (unique per user in `orders`). Stock is decremented with a single atomic `UPDATE … WHERE stock_quantity >= $qty` inside the order transaction; stock is restored on cancellation.

### 2.11 Seeded sample data honesty
Every seeded seller, review and user gets `is_demo = true`; the UI shows a small "Sample data" marker where relevant. No "certified / organic / authentic" claims in seed copy.

### 2.12 Notifications
The brief lists a `notifications` table but no delivery channel. **v1 = in-app only.** Email/SMS (e.g. an SMS provider) is listed as a future improvement because it needs a provider account.

### 2.13 Moderation toggle
"Approve products when moderation is enabled" implies a platform setting. Stored in `platform_settings` (`product_moderation_enabled`).

---

## 3. Risks and challenges

| Risk | Why it matters | Mitigation |
|---|---|---|
| Scope size | This is ~6–8 months of team work | Strict phases, vertical slices, approval gates |
| Real payments | No Telebirr/CBE Birr sandbox without a merchant agreement | Adapter interface + clearly labelled mock provider; never mark paid without a verified confirmation |
| Race conditions | Double-click checkout, last-item stock, coupon limits | Transactions, atomic updates, idempotency keys, row locks |
| Authorization bugs | Seller sees another seller's orders | Ownership checks live in SQL (`WHERE store_id = $1`), plus tests for every seller/admin route |
| Amharic typography | Wrong fonts break layout (taller glyphs, wider text) | Noto Sans/Serif Ethiopic self-hosted & subsetted; layouts tested in both languages |
| 3D on weak devices | Heavy WebGL can freeze cheap phones | 3D is progressive enhancement: lazy-loaded, device/bandwidth gated, static poster fallback |
| Image weight | Product photos dominate load time | Resize on upload, WebP, responsive `srcset`, lazy loading |
| Real product photography | Brief wants "authentic-looking" images | Use properly licensed images only (see roadmap Phase 2 task); never scrape other marketplaces |

---

## 4. Non-functional targets

- Mobile-first; no horizontal overflow at 360 px width.
- Home page ≤ ~250 KB JS (gzip) *before* the lazy 3D chunk; 3D chunk loaded only when idle and allowed.
- API p95 < 300 ms for list endpoints on seed-sized data; all list endpoints paginated (max 50).
- Every state-changing endpoint validated; every authorized route has a negative test.
- No secrets in the repo; `.env.example` only.

---

## 5. Dependencies and their purpose

### Backend
| Package | Purpose |
|---|---|
| express | HTTP server/routing |
| pg | PostgreSQL driver (raw SQL, pooling, transactions) |
| jsonwebtoken | Sign/verify access tokens |
| bcrypt | Password hashing (cost 12) |
| express-validator | Request validation/sanitisation |
| dotenv | Load `.env` in development |
| cors | Origin allow-list |
| helmet | Security headers |
| express-rate-limit | Brute-force / abuse limits |
| multer | Multipart parsing (memory storage) |
| cookie-parser | *(addition)* read httpOnly auth cookies |
| sharp | *(addition)* resize/convert uploaded images, strip metadata |
| pino + pino-http | *(addition)* structured logs without leaking secrets |
| @supabase/supabase-js *or* cloudinary | *(addition, D2)* object storage for images |
| vitest + supertest | *(dev)* API and unit tests |

### Frontend
| Package | Purpose |
|---|---|
| react, react-dom, react-router-dom | UI + routing + protected routes |
| axios | API client with interceptors (refresh flow) |
| tailwindcss | Styling with design tokens |
| lucide-react | Icons |
| recharts | Seller/admin charts |
| i18next, react-i18next | *(addition, D5)* translations, plurals, interpolation |
| three, @react-three/fiber, @react-three/drei | *(addition, D6)* 3D scenes, lazy-loaded |
| vitest, @testing-library/react | *(dev)* component tests |
| @playwright/test | *(dev)* end-to-end + responsive checks |

State management: **Context API + small custom hooks** (auth, cart, language). No Redux — nothing here needs it.

---

## 6. Decisions requiring your approval

| # | Decision | My recommendation | Alternative |
|---|---|---|---|
| **D1** | Auth tokens | httpOnly cookies, access + rotating refresh, same-site subdomains | Bearer token in memory (simpler cross-domain, weaker) |
| **D2** | Image storage | Supabase Storage (same vendor as DB) | Cloudinary (built-in transforms) |
| **D3** | Migrations | Plain numbered `.sql` files + ~60-line runner | `node-pg-migrate` (extra dependency) |
| **D4** | Delivery fee model | One fee per order, by zone | Per-seller-package fee |
| **D5** | i18n library | i18next | Hand-rolled context + JSON |
| **D6** | 3D layer | three + react-three-fiber, lazy, with fallback | CSS-3D only (lighter, less impressive) |
| **D7** | Calendar display | Gregorian default, optional Ethiopian calendar in Amharic mode | Gregorian only |
| **D8** | Order status model | Derived from seller sub-orders (§2.1) | Single status, one seller per order |
| **D9** | Brand direction | "Merkato Ledger" concept in `DESIGN_DIRECTION.md` | Provide a reference site/mood you prefer |
| **D10** | Brand name usage | "Ethio Market" is a generic-sounding name; check trademark/domain before launch | — |

## 7. Document map

| File | Contents |
|---|---|
| `PROJECT_OVERVIEW.md` | This file |
| `SYSTEM_ARCHITECTURE.md` | Architecture, folders, auth, payments, security |
| `DATABASE_DESIGN.md` | Tables, relationships, key SQL |
| `API_DOCUMENTATION.md` | Conventions and every endpoint |
| `DEVELOPMENT_ROADMAP.md` | Phases, complexity, exit criteria |
| `DESIGN_DIRECTION.md` | Visual identity and 3D plan |
