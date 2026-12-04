# Database Design (PostgreSQL, raw SQL)

Conventions
- Primary keys: `BIGINT GENERATED ALWAYS AS IDENTITY` for internal tables. Public-facing URLs use `slug` (products, stores, categories) or `order_number` (orders) so IDs are not guessable.
- Money: `NUMERIC(12,2)`, CHECK `>= 0`, currency fixed to ETB (`CHAR(3) DEFAULT 'ETB'` where stored).
- Timestamps: `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `updated_at` maintained by a shared trigger.
- Enums as `TEXT` + `CHECK (... IN (...))` (easier to migrate than `CREATE TYPE`).
- Locale: `CHAR(2)` ∈ (`en`, `am`).
- `is_demo BOOLEAN NOT NULL DEFAULT false` on seeded users/stores/products/reviews.
- Extensions: `pg_trgm`, `citext`.

The brief's 22 tables are all included. **Added (justified):** `seller_orders`, `order_status_history`, `refresh_tokens`, `payment_events`, `banners`, `platform_settings`, `newsletter_subscribers`, and `category_translations` / `banner_translations` / `delivery_zone_translations` (same pattern as `product_translations`). 11 → 29 tables sounds like a lot; each solves a concrete problem named below, nothing is decorative.

---

## 1. Relationship overview

```mermaid
erDiagram
  users ||--o{ addresses : has
  users ||--o| seller_profiles : "applies as"
  seller_profiles ||--|| stores : owns
  users ||--o{ refresh_tokens : sessions
  users ||--o| carts : has
  carts ||--o{ cart_items : contains
  users ||--o| wishlists : has
  wishlists ||--o{ wishlist_items : contains
  categories ||--o{ categories : "parent of"
  categories ||--o{ products : groups
  stores ||--o{ products : sells
  products ||--o{ product_translations : "en/am text"
  products ||--o{ product_images : has
  products ||--|{ product_variants : "has (>=1)"
  product_variants ||--o{ cart_items : "in"
  product_variants ||--o{ wishlist_items : "optional"
  users ||--o{ orders : places
  orders ||--|{ seller_orders : "split per store"
  stores ||--o{ seller_orders : fulfils
  seller_orders ||--|{ order_items : contains
  seller_orders ||--o{ order_status_history : timeline
  product_variants ||--o{ order_items : "snapshot of"
  orders ||--o{ payments : paid_by
  payments ||--o{ payment_events : "provider events"
  coupons ||--o{ coupon_usages : used
  orders ||--o| coupon_usages : applies
  delivery_zones ||--o{ orders : "priced by"
  products ||--o{ reviews : reviewed
  users ||--o{ reviews : writes
  order_items ||--o| reviews : "verifies"
  users ||--o{ notifications : receives
  users ||--o{ audit_logs : "actor"
```

---

## 2. Tables

### Identity & access
**users** — one row per human, any role.
`id, email CITEXT UNIQUE NULL, phone TEXT UNIQUE NULL, password_hash, full_name, role ∈ (customer, seller, admin), status ∈ (active, suspended), preferred_locale, avatar_url, email_verified_at, last_login_at, is_demo, timestamps`
CHECK: `email IS NOT NULL OR phone IS NOT NULL`. Phone stored normalised `+251…`.

**refresh_tokens** — rotating sessions. `id, user_id FK, token_hash UNIQUE, family_id UUID, used_at, revoked_at, expires_at, user_agent, ip`. Enables logout, reuse detection, "sign out everywhere".

**addresses** — saved delivery addresses. `id, user_id FK, label, full_name, phone, region, city, sub_city, address_line, instructions, is_default`. Partial unique index: one default per user.

### Sellers
**seller_profiles** — the *application*. `id, user_id FK UNIQUE, business_name, business_type, phone, region, city, tax_id (optional), status ∈ (pending, approved, rejected, suspended), reviewed_by FK users, reviewed_at, rejection_reason`.
**stores** — the public storefront (created at application, hidden until approved). `id, seller_profile_id FK UNIQUE, slug UNIQUE, name, logo_url, banner_url, description_en, description_am, region, city, is_active, is_demo`.
*Why two tables:* an application can be rejected/edited without touching a public store; the brief lists both.

### Catalogue
**categories** — `id, parent_id FK NULL, slug UNIQUE, image_url, sort_order, is_active`. **category_translations** — `(category_id, locale) PK, name, description`.

**products** — `id, store_id FK, category_id FK, slug UNIQUE, base_price NUMERIC CHECK >=0, sale_price NUMERIC NULL CHECK (sale_price < base_price), sale_starts_at, sale_ends_at, status ∈ (draft, pending_review, active, rejected, inactive), rejection_reason, rating_avg NUMERIC(3,2) DEFAULT 0, rating_count INT DEFAULT 0, sold_count INT DEFAULT 0, is_featured, is_demo, timestamps`.
**product_translations** — `(product_id, locale) PK, name, description, specs JSONB`. `specs` is an ordered array like `[{"label":"Origin region","value":"Yirgacheffe"}]` — flexible per category without extra tables. Must have an `en` row (enforced in service + test).
**product_images** — `id, product_id FK, url, alt_en, alt_am, sort_order, is_primary`. Partial unique index: one primary per product.
**product_variants** — `id, product_id FK, sku UNIQUE, option_values JSONB ({"size":"M","color":"Red"}), price_override NUMERIC NULL, stock_quantity INT CHECK >= 0, low_stock_threshold, is_default, is_active`. Every product has ≥ 1 variant.

*Effective price* (computed in SQL by a view or a function used by services):
`COALESCE(variant.price_override, CASE WHEN now() BETWEEN sale_starts_at AND sale_ends_at THEN sale_price END, base_price)`.

### Shopping
**carts** — `id, user_id FK UNIQUE`. **cart_items** — `id, cart_id FK, variant_id FK, quantity CHECK 1..99, UNIQUE(cart_id, variant_id)`. No prices stored — always read live.
**wishlists / wishlist_items** — `UNIQUE(wishlist_id, product_id)`.

### Orders
**orders** (customer-level) —
`id, order_number UNIQUE (e.g. EM-240612-A7K3), user_id FK (RESTRICT), idempotency_key, UNIQUE(user_id, idempotency_key), status (derived), subtotal, discount_total, delivery_fee, tax_total, grand_total (all NUMERIC), coupon_id FK NULL, delivery_zone_id FK, shipping_address JSONB (snapshot), customer_name, customer_phone, delivery_notes, payment_method, created_at`.
CHECK: `grand_total = subtotal - discount_total + delivery_fee` (tax shown inclusive, informational).

**seller_orders** — one per store per order. `id, order_id FK, store_id FK, status, subtotal, UNIQUE(order_id, store_id), confirmed_at, shipped_at, delivered_at, cancelled_at, cancel_reason`.
**order_items** — `id, seller_order_id FK, variant_id FK (SET NULL allowed), product_id, store_id, product_name_snapshot, variant_label_snapshot, sku_snapshot, unit_price (what was charged), quantity, line_total`. Snapshots mean later edits/deletes never rewrite history.
**order_status_history** — `id, seller_order_id FK, from_status, to_status, changed_by FK users, note, created_at`. Source for the customer timeline.

### Payments
**payments** — `id, order_id FK, provider ∈ (cod, mock, telebirr, cbebirr), amount, currency CHECK = 'ETB', status ∈ (pending, successful, failed, refunded), provider_reference, paid_at, failure_reason`.
**payment_events** — append-only log of every callback/confirmation. `id, payment_id FK, provider, provider_event_id, event_type, payload JSONB (sanitised), signature_verified BOOLEAN, created_at, UNIQUE(provider, provider_event_id)`. The unique key makes callbacks idempotent; it is also the audit trail for "why is this marked paid".

### Delivery
**delivery_zones** — `id, region, city NULL, fee, free_delivery_threshold NULL, eta_min_days, eta_max_days, is_available, UNIQUE(region, city)`. **delivery_zone_translations** — display names/notes.

### Marketing
**coupons** — `id, code CITEXT UNIQUE, type ∈ (percent, fixed, free_delivery), value, min_order_total, max_discount NULL, usage_limit NULL, per_user_limit DEFAULT 1, starts_at, ends_at, is_active`. CHECK: percent between 1 and 100.
**coupon_usages** — `id, coupon_id FK, user_id FK, order_id FK UNIQUE, discount_amount, created_at`.
**banners** (+ **banner_translations**) — homepage promo slots: `id, placement, image_url, link_url, starts_at, ends_at, sort_order, is_active`.
**newsletter_subscribers** — `email CITEXT UNIQUE, locale, subscribed_at, unsubscribed_at`.

### Engagement & ops
**reviews** — `id, product_id FK, user_id FK, order_item_id FK UNIQUE NULL, rating CHECK 1..5, title, body, status ∈ (visible, hidden), is_demo, UNIQUE(product_id, user_id)`. Only users with a **delivered** order item of that product can post (checked in service, tested).
**notifications** — `id, user_id FK, type, payload JSONB, read_at, created_at` (in-app only in v1).
**audit_logs** — `id, actor_user_id FK NULL, action, entity_type, entity_id, before JSONB, after JSONB, ip, created_at`. Written for: approvals/rejections, suspensions, role changes, price/stock edits by admin, payment status changes, settings edits.
**platform_settings** — `key TEXT PK, value JSONB, updated_by, updated_at`. Examples: `product_moderation_enabled`, `tax_rate`, `min_order_total`, `site_announcement`.

---

## 3. Indexes (initial set)

| Index | For |
|---|---|
| `products(status, category_id, created_at DESC)` | listing/new arrivals |
| `products(store_id, status)` | seller product list |
| `products(is_featured) WHERE status='active'` (partial) | home featured |
| `products(sold_count DESC)`, `products(rating_avg DESC)` | sorts |
| `product_translations USING GIN (name gin_trgm_ops)` | Amharic/English search |
| `product_translations USING GIN (to_tsvector('simple', description))` | description search |
| `product_variants(product_id)`, `(sku)` unique | joins / lookups |
| `orders(user_id, created_at DESC)` | my orders |
| `seller_orders(store_id, status, created_at DESC)` | seller inbox |
| `order_items(product_id)` | best-seller & review verification |
| `cart_items(cart_id)`, `wishlist_items(wishlist_id)` | account pages |
| `reviews(product_id, status, created_at DESC)` | product page |
| `payment_events(provider, provider_event_id)` unique | idempotent callbacks |
| `refresh_tokens(user_id)`, `(family_id)` | session revoke |
| `notifications(user_id, read_at)` | unread badge |
| `audit_logs(entity_type, entity_id)`, `(created_at DESC)` | admin audit |

Rule: no index is added without a query that needs it; `EXPLAIN ANALYZE` on seed-scale + 50k generated products in Phase 4.

---

## 4. Key SQL patterns (what you will maintain)

**Atomic stock claim**
```sql
UPDATE product_variants
SET stock_quantity = stock_quantity - $2
WHERE id = $1 AND is_active AND stock_quantity >= $2
RETURNING id, stock_quantity;
```

**Product list with filters (whitelisted sort, parameterised filters)**
```sql
SELECT p.id, p.slug, COALESCE(t.name, te.name) AS name, p.rating_avg, p.rating_count,
       s.name AS store_name, price.effective_price, price.original_price
FROM products p
JOIN stores s ON s.id = p.store_id AND s.is_active
LEFT JOIN product_translations t  ON t.product_id = p.id AND t.locale = $1
JOIN      product_translations te ON te.product_id = p.id AND te.locale = 'en'
CROSS JOIN LATERAL (SELECT ... ) price         -- effective price calc
WHERE p.status = 'active'
  AND ($2::bigint IS NULL OR p.category_id = $2)
  AND ($3::numeric IS NULL OR price.effective_price >= $3)
  AND ($4::numeric IS NULL OR price.effective_price <= $4)
  AND ($5::text   IS NULL OR te.name % $5 OR t.name ILIKE '%' || $5 || '%')
ORDER BY <whitelisted column from a JS map, never from user text>
LIMIT $6 OFFSET $7;
```

**Seller ownership**
```sql
SELECT so.* FROM seller_orders so
JOIN stores st ON st.id = so.store_id
JOIN seller_profiles sp ON sp.id = st.seller_profile_id
WHERE so.id = $1 AND sp.user_id = $2;
```

**Rating refresh (inside review transaction)**
```sql
UPDATE products SET
  rating_avg   = COALESCE((SELECT ROUND(AVG(rating)::numeric,2) FROM reviews WHERE product_id=$1 AND status='visible'),0),
  rating_count = (SELECT COUNT(*) FROM reviews WHERE product_id=$1 AND status='visible')
WHERE id = $1;
```

---

## 5. Deletion & integrity rules
- Users, stores, products, orders are **never hard-deleted** by the app: users → `suspended`, products → `inactive`. This preserves order history.
- `order_items.variant_id` is `ON DELETE SET NULL` (snapshots keep history readable); `orders.user_id` is `RESTRICT`.
- Cart/wishlist rows cascade with their owner/variant.
- Seeds are idempotent (`ON CONFLICT DO NOTHING`) and every demo row has `is_demo = true`.

## 6. Migrations
Numbered, forward-only SQL files in `database/migrations/` applied by a small runner that records applied files in a `schema_migrations` table inside a transaction each. `schema.sql` is a consolidated reference regenerated after each phase.

Planned order: `001_extensions_and_helpers` → `002_users_auth` → `003_sellers_stores` → `004_catalogue` → `005_shopping` → `006_delivery_coupons` → `007_orders_payments` → `008_reviews_notifications_audit` → `009_marketing_settings`.
