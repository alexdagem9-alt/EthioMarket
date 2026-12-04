# System Architecture

## 1. High-level view

```mermaid
flowchart LR
  subgraph Client["Browser (React + Vite SPA)"]
    UI[Pages & components]
    I18N[i18next: en / am]
    THREE[Lazy 3D chunk]
    AX[Axios client]
  end
  subgraph API["Node + Express API"]
    MW[helmet · cors · rate-limit · auth · validate]
    RT[routes] --> CT[controllers] --> SV[services]
    SV --> PAY[payment adapters]
    SV --> DB[(pg Pool)]
    SV --> ST[Image storage adapter]
  end
  PG[(PostgreSQL)]
  OBJ[(Object storage)]
  TB[Telebirr / CBE Birr — future]
  UI --> AX -->|cookies, JSON| MW
  DB --> PG
  ST --> OBJ
  PAY -.-> TB
```

**Principle:** controllers handle HTTP (parse, call service, shape response). Services own business rules and run SQL. Nothing in routes. The frontend never calculates anything the backend must decide (price, stock, totals, role).

---

## 2. Folder structure

```
ethio-market/
├── README.md
├── .gitignore
├── docs/                         # these planning docs
├── database/
│   ├── migrations/               # 001_extensions.sql, 002_users.sql, ...
│   ├── schema.sql                # generated/consolidated reference
│   ├── seed.sql                  # demo data (flagged is_demo)
│   └── README.md
├── backend/
│   ├── package.json
│   ├── .env.example
│   ├── src/
│   │   ├── server.js             # boot, graceful shutdown
│   │   ├── app.js                # express app, middleware order
│   │   ├── config/               # env.js (validated), db.js (Pool), cors.js, constants.js
│   │   ├── database/             # query.js, withTransaction.js, migrate.js, seed.js
│   │   ├── middleware/           # authenticate, authorize, ownership, validate, upload, rateLimiters, errorHandler, notFound, requestId
│   │   ├── routes/               # one file per resource; index.js mounts /api
│   │   ├── controllers/
│   │   ├── services/             # auth, product, cart, order, checkout, pricing, inventory, coupon, delivery, review, seller, admin, report, notification
│   │   ├── payments/             # PaymentProvider.js (interface), cod.js, mock.js, telebirr.js (stub), cbebirr.js (stub), registry.js
│   │   ├── storage/              # ImageStorage interface, local.js (dev), supabase.js
│   │   ├── validators/
│   │   └── utils/                # money.js, phone.js, ApiError.js, asyncHandler.js, pagination.js, sortWhitelist.js, slugify.js, logger.js
│   └── tests/
│       ├── helpers/              # test DB setup, factories, auth helpers
│       ├── auth.test.js  products.test.js  cart.test.js  orders.test.js
│       ├── payments.test.js  seller-permissions.test.js  admin-permissions.test.js
│       └── security.test.js
└── frontend/
    ├── package.json  vite.config.js  tailwind.config.js  index.html
    ├── public/fonts/             # self-hosted Noto Sans/Serif Ethiopic (subset)
    ├── e2e/                      # Playwright
    └── src/
        ├── main.jsx  App.jsx
        ├── assets/               # logo svg, patterns, 3d/*.glb (Draco), posters
        ├── translations/         # en/{common,nav,product,checkout,account,orders,errors,validation}.json, am/…
        ├── context/              # AuthContext, CartContext, LanguageContext, ToastContext
        ├── hooks/                # useAuth, useCart, useDebounce, useMediaQuery, useReducedMotion, useCanRender3D
        ├── services/             # api.js (axios), auth.js, products.js, cart.js, orders.js, seller.js, admin.js
        ├── utils/                # formatMoney, formatDate (Gregorian/EC), phone, cn
        ├── routes/               # AppRoutes, ProtectedRoute, RoleRoute
        ├── components/
        │   ├── common/           # Button, Input, Select, Modal, ConfirmDialog, Skeleton, EmptyState, ErrorState, Pagination, Badge, Toast, Stepper
        │   ├── layout/           # AnnouncementBar, Header, MobileNav, Footer, DashboardShell
        │   ├── products/         # ProductCard, ProductGrid, FilterPanel, SortSelect, Gallery, VariantPicker, ReviewList, ReviewForm
        │   ├── cart/             # CartDrawer, CartLine, CouponBox, CartSummary
        │   ├── checkout/         # StepCustomer, StepAddress, StepDelivery, StepPayment, StepSummary, Confirmation
        │   ├── three/            # HeroScene, ProductTurntable, SceneFallback  (lazy)
        │   └── dashboard/        # StatCard, SalesChart, DataTable, StatusSelect
        └── pages/
            ├── home/  products/  categories/  auth/  cart/  checkout/
            ├── account/          # Profile, Orders, OrderDetail, Tracking, Addresses, Wishlist, Reviews, Settings
            ├── seller/           # Apply, Overview, Products, ProductForm, Orders, Analytics, StoreSettings
            └── admin/            # Overview, Users, Sellers, Products, Categories, Orders, Delivery, Coupons, Banners, Reviews, Reports, Settings
```

---

## 3. Authentication & authorization

### 3.1 Flow
```mermaid
sequenceDiagram
  participant B as Browser
  participant A as API
  participant D as DB
  B->>A: POST /auth/login {email|phone, password}
  A->>D: SELECT user (parameterised)
  A->>A: bcrypt.compare (constant-time path even if user missing)
  A->>D: INSERT refresh_tokens (sha256(token), family_id, expires)
  A-->>B: Set-Cookie em_at (15m) + em_rt (14d, path=/api/auth) — httpOnly, Secure, SameSite
  B->>A: GET /products/... (cookie)
  A->>A: authenticate → req.user {id, role, status}
  Note over B,A: On 401 TOKEN_EXPIRED, axios interceptor calls POST /auth/refresh once, then retries
  B->>A: POST /auth/refresh
  A->>D: find hashed token; mark used; issue new in same family
  Note over A,D: Reuse of a used token ⇒ revoke whole family
```

- Passwords: bcrypt cost 12, min 8 chars, checked against a short common-password list.
- Login accepts email **or** Ethiopian phone number (many users will prefer phone).
- Account `status` ∈ `active | suspended | pending`; `authenticate` re-checks status from DB so suspensions take effect immediately.
- CSRF: SameSite cookies + requirement of a custom header (`X-Requested-With: ethio-market`) on all non-GET requests + strict CORS origin.
- Login/register rate limits: 5 failed logins / 15 min per IP+identifier.

### 3.2 Three layers of access control
1. **Role** — `authorize('admin')`, `authorize('seller')`.
2. **Account state** — sellers must have `seller_profiles.status = 'approved'` and an active store to create/publish products.
3. **Ownership in SQL** — never "fetch then compare". Example:
   ```sql
   UPDATE products SET ... WHERE id = $1 AND store_id = $2   -- 0 rows ⇒ 404
   SELECT * FROM orders WHERE id = $1 AND user_id = $2        -- customer
   ```
   Returning **404 (not 403)** for resources you do not own avoids confirming they exist.

### 3.3 Mass-assignment protection
Each endpoint has an explicit field allow-list built by the validator; request bodies are never spread into SQL. `role`, `status`, `price_total`, `store_id`, `user_id` are never read from bodies.

---

## 4. Checkout & order architecture

`POST /api/orders` (one DB transaction):

1. Require `Idempotency-Key`; if an order with `(user_id, key)` exists → return it (no duplicate).
2. Load cart lines joined to **current** variant/product prices and `is_active`/approval state.
3. For each line: atomic stock claim
   ```sql
   UPDATE product_variants SET stock_quantity = stock_quantity - $qty
   WHERE id = $variant AND stock_quantity >= $qty RETURNING id;
   ```
   0 rows ⇒ rollback with `INSUFFICIENT_STOCK` and the offending item.
4. `pricing.service`: line totals (sale window respected) → coupon (re-validated with row lock on the coupon) → delivery fee from zone & free-delivery threshold → total, all in integer santim.
5. Insert `orders`, group items by store → `seller_orders`, insert `order_items` with **price/name snapshots**, `coupon_usages`, `order_status_history`, `payments` (status `pending`), clear cart, notify sellers.
6. COMMIT. On any failure, ROLLBACK (stock is therefore never leaked).

Cancellation (customer before "Shipped", seller/admin per rules): transaction that restores stock, reverses coupon usage if applicable, and sets payment status appropriately.

### Status model
- `seller_orders.status`: `pending → confirmed → processing → shipped → out_for_delivery → delivered`, or `cancelled`. Forward-only transitions enforced in `order.service` (a transition table, not ad-hoc ifs).
- `orders.status` is derived (all cancelled ⇒ cancelled; all delivered/cancelled ⇒ delivered; otherwise the *least advanced* active sub-order).
- COD: payment becomes `successful` only when the **delivery is confirmed** by the seller/admin (cash collected), recorded in `payment_events`.

---

## 5. Payment architecture

```js
// payments/PaymentProvider.js  (interface)
class PaymentProvider {
  get id() {}                                 // 'cod' | 'mock' | 'telebirr' | 'cbebirr'
  async initiate(order, payment) {}           // → { status:'pending', redirectUrl?, providerRef? }
  async verifyCallback(req) {}                // → { valid, providerRef, status, rawEvent }  (signature check!)
  async refund(payment, amount) {}            // → { status }
}
```

| Provider | v1 behaviour |
|---|---|
| `cod` | Fully functional. `pending` until cash collected on delivery. |
| `mock` | **Clearly labelled sandbox.** A dev-only page lets a developer "approve/fail" a payment; it calls the same callback path as a real provider would. Disabled when `NODE_ENV=production`. UI shows a visible "TEST PAYMENT" banner. |
| `telebirr`, `cbebirr` | Stubs implementing the interface that throw `NOT_CONFIGURED`; hidden from checkout unless `ENABLE_<PROVIDER>=true` and credentials exist. |

Rules:
- Payment states: `pending | successful | failed | refunded`.
- Only `verifyCallback` (signature-verified, idempotent via `payment_events` unique key) can move a payment to `successful`. The browser returning from a redirect **never** marks success.
- Amount and currency are checked against the order on every callback.
- No card data, no provider secrets in DB or logs.
- **To go live you will need:** a merchant agreement/account with each provider, their official API documentation, sandbox + production credentials, callback URL registration, and their signature algorithm details. I will not guess these APIs.

---

## 6. Delivery

- `delivery_zones`: region (+ optional city/sub-city), fee, free-delivery threshold, estimated days min/max, `is_available`. Admin CRUD.
- Address → zone resolution: most specific match wins (city+region → region → "other regions" default).
- `GET /api/delivery/quote?addressId=` returns fee + ETA; checkout re-computes server-side.
- Tracking = our own status timeline only. **No "live courier tracking"** claims until a courier integration exists.

---

## 7. Security strategy (maps to the 20 brief items)

| # | Control | Where |
|---|---|---|
| 1 | bcrypt cost 12 | auth.service |
| 2–3 | JWT + httpOnly cookies, rotation, reuse detection | auth.service, middleware |
| 4–5 | RBAC + ownership in SQL | authorize, services |
| 6 | Parameterised queries only; ESLint rule/grep test bans string-built SQL | `database/query.js` |
| 7–8 | express-validator schemas per route; sanitisation for text; output escaping handled by React | validators |
| 9 | Global limiter + strict auth/checkout/upload limiters | rateLimiters |
| 10 | helmet with explicit CSP | app.js |
| 11 | CORS allow-list from env, `credentials: true` | config/cors |
| 12–13 | Upload: size ≤ 3 MB, ≤ 8 images, magic-byte sniffing (not just extension/MIME), re-encode via sharp (kills embedded payloads), random filenames | upload middleware |
| 14 | `env.js` validates required vars at boot; secrets never logged | config |
| 15 | `ApiError` for expected errors; unknown errors → generic 500 + request id | errorHandler |
| 16 | Field allow-lists | validators |
| 17–18 | Server-side pricing & stock claim | pricing/inventory/order services |
| 19 | `WHERE user_id` on every order read | order.service |
| 20 | Idempotency-Key | checkout |

Extras: `X-Request-Id` on every response; audit log for admin actions and role/status changes; DB roles — app connects with a least-privilege user (no superuser).

---

## 8. Internationalisation architecture

- **UI strings:** i18next namespaces `common, nav, product, checkout, account, orders, errors, validation` in `translations/{en,am}/`.
- **Content:** `*_translations` tables; API returns the requested locale with English fallback (`?lang=am` or `Accept-Language`; logged-in users' saved preference wins).
- **Errors:** API returns stable `error.code` (e.g. `INSUFFICIENT_STOCK`); the frontend maps code → localized message. Validation messages likewise by code + field.
- **Fonts:** Noto Sans Ethiopic (UI) and Noto Serif Ethiopic (display), `font-display: swap`, subsetted.
- **Layout:** line-height and spacing tokens tuned for Ethiopic glyphs; every screenshot test runs in both languages.
- Language persisted in cookie/profile (not localStorage-as-database).

---

## 9. Frontend architecture notes

- **Routing:** public / customer-protected / `RoleRoute role="seller"` / `RoleRoute role="admin"`. Route guards are UX only; the API enforces everything.
- **Data fetching:** service modules + a small `useAsync`/`useQuery`-style hook with loading/empty/error states standardised in `components/common`.
- **Forms:** controlled components; validation mirrors backend rules (same constraints, backend remains the authority).
- **Cart:** server-side cart for logged-in users (the DB is the source of truth). Guests get an in-memory/cookie cart merged on login (**a guest cart is never the "database"**).
- **Code splitting:** route-level `React.lazy`; dashboards and the 3D chunk never load for ordinary shoppers.

---

## 10. Deployment topology

| Layer | Recommendation |
|---|---|
| Frontend | Vercel or Netlify, custom domain `app.example.com` |
| API | Render (or Railway/Fly), `api.example.com` — same site as frontend for cookies |
| DB | Supabase PostgreSQL (use the pooled connection string for the API) |
| Images | Supabase Storage / Cloudinary + CDN |
| CI | GitHub Actions: lint → backend tests (Postgres service container) → frontend tests → build |

## 11. Testing strategy

| Level | Tool | Focus |
|---|---|---|
| API integration | Vitest + Supertest against a real test Postgres (schema rebuilt per run, transaction-per-test where possible) | auth, RBAC, ownership, cart, checkout, stock, coupons, payments |
| Unit | Vitest | money, phone, pricing, status transitions, pagination/sort whitelist |
| Component | Testing Library | forms, cart, filters, language switch |
| E2E / responsive | Playwright (Chromium + mobile viewport, EN + AM) | browse → cart → COD checkout; seller flow; admin approval |
| Security cases | Supertest | unauthorized access, other user's order, other seller's product, invalid IDs, negative qty/price, insufficient stock, forged payment callback, duplicate checkout |

I will only report tests as passing after actually running them.
