# API Documentation (design — Phase 1)

Base URL: `/api` · Format: JSON · Auth: httpOnly cookies (`em_at`, `em_rt`) · Locale: `?lang=en|am` or `Accept-Language` (saved user preference wins).

## 1. Conventions

**Success**
```json
{ "success": true, "data": { }, "meta": { "page": 1, "limit": 20, "total": 143, "totalPages": 8 } }
```
`meta` only on paginated lists.

**Error**
```json
{ "success": false, "error": { "code": "INSUFFICIENT_STOCK", "message": "…", "details": [ { "field": "items[0].quantity", "code": "MAX_STOCK", "max": 3 } ] }, "requestId": "…" }
```
`code` is stable and translated by the frontend; `message` is English for developers. Unknown errors return a generic `INTERNAL_ERROR` — never stack traces or SQL.

**Status codes:** 200 OK · 201 Created · 204 No Content · 400 malformed · 401 not signed in / token expired · 403 role or account state forbids · 404 not found *or not yours* · 409 conflict (duplicate, stock, state) · 422 validation failed · 429 rate limited · 500 server.

**Pagination:** `?page=1&limit=20` (limit max 50). **Sorting:** `?sort=price_asc|price_desc|popular|rating|newest` — mapped to a server-side whitelist. **Non-GET requests** require header `X-Requested-With: ethio-market`; checkout requires `Idempotency-Key`.

Legend — Auth: 🌐 public · 👤 any signed-in · 🛒 customer · 🏪 seller (approved unless noted) · 🛡 admin.

---

## 2. Authentication & account
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/auth/register` | 🌐 | `{fullName, email?, phone?, password, locale}` → customer. Rate-limited |
| POST | `/auth/login` | 🌐 | `{identifier, password}`; sets cookies |
| POST | `/auth/logout` | 👤 | revokes refresh family, clears cookies |
| POST | `/auth/refresh` | 🌐 | rotates refresh token |
| GET | `/auth/me` | 👤 | profile + role + seller status |
| POST | `/auth/change-password` | 👤 | requires current password; revokes other sessions |
| PATCH | `/users/me` | 👤 | allow-list: name, phone, locale, avatar |
| GET/POST | `/users/me/addresses` | 👤 | list / create |
| PUT/DELETE | `/users/me/addresses/:id` | 👤 | own only |
| POST | `/users/me/addresses/:id/default` | 👤 | |
| GET | `/notifications` · POST `/notifications/:id/read` | 👤 | in-app |

## 3. Catalogue (public)
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/home` | 🌐 | one call: banners, categories (+counts), featured, best-selling, new, traditional, featured stores, offers |
| GET | `/categories` · `/categories/:idOrSlug` | 🌐 | with product counts, translations |
| GET | `/products` | 🌐 | filters: `q, category, minPrice, maxPrice, store, minRating, inStock, newArrivals, onSale` + sort + pagination |
| GET | `/products/:idOrSlug` | 🌐 | images, variants, specs, store, rating summary, related |
| GET | `/products/:id/reviews` | 🌐 | paginated, `sort=newest|helpful` |
| POST | `/products/:id/reviews` | 🛒 | only after a delivered purchase; one per product |
| PUT/DELETE | `/reviews/:id` | 🛒 | own review |
| GET | `/stores/:slug` · `/stores/:slug/products` | 🌐 | |
| POST | `/newsletter` | 🌐 | `{email, locale}` |

## 4. Products (seller write access)
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/products` | 🏪 | creates `draft` or `pending_review`/`active` depending on moderation setting; `store_id` taken from session, **never** the body |
| PUT | `/products/:id` | 🏪 own / 🛡 | field allow-list |
| DELETE | `/products/:id` | 🏪 own / 🛡 | soft: sets `inactive` |
| POST | `/products/:id/images` | 🏪 own | multipart ≤ 8 files, ≤ 3 MB each |
| DELETE | `/products/:id/images/:imageId` | 🏪 own | |
| PUT | `/products/:id/variants` | 🏪 own | replace/update variants & stock |

## 5. Cart, wishlist, coupons
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/cart` | 🛒 | live prices, availability flags, computed preview totals |
| POST | `/cart/items` | 🛒 | `{variantId, quantity}` merge if exists |
| PUT | `/cart/items/:id` | 🛒 | quantity |
| DELETE | `/cart/items/:id` | 🛒 | |
| POST | `/cart/merge` | 🛒 | merge guest cart after login |
| POST | `/coupons/validate` | 🛒 | `{code}` → discount preview (final check happens at checkout) |
| GET | `/wishlist` | 🛒 | |
| POST | `/wishlist` | 🛒 | `{productId}` |
| DELETE | `/wishlist/:productId` | 🛒 | |

## 6. Delivery, checkout, orders, payments
| Method | Path | Auth | Notes |
|---|---|---|---|
| GET | `/delivery/regions` | 🌐 | regions/cities with availability |
| GET | `/delivery/quote?addressId=` | 🛒 | fee + ETA + free-delivery progress |
| POST | `/orders` | 🛒 | **Checkout.** Body: `{addressId \| address, paymentMethod, couponCode?, notes?}`. Header `Idempotency-Key`. Prices/totals in the body are ignored. Returns order + payment |
| GET | `/orders` | 🛒 | own, paginated |
| GET | `/orders/:id` | 🛒 | own only (404 otherwise) |
| GET | `/orders/:id/tracking` | 🛒 | timeline from `order_status_history` per seller package |
| POST | `/orders/:id/cancel` | 🛒 | allowed before `shipped`; restores stock |
| POST | `/payments/:orderId/initiate` | 🛒 | for online providers; returns redirect/sandbox URL |
| POST | `/payments/webhook/:provider` | 🌐 (signature-verified) | only path that can mark `successful` |
| POST | `/payments/mock/:paymentId/resolve` | dev only | `{outcome: 'success'|'fail'}`; 404 in production; routes through the same callback logic |

## 7. Seller
| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/seller/apply` | 👤 | creates `seller_profiles` (pending) + store (inactive) |
| GET/PUT | `/seller/store` | 🏪* | *allowed while pending to edit the application |
| GET | `/seller/dashboard` | 🏪 | totals, pending orders, low stock, recent activity |
| GET | `/seller/products` | 🏪 | own only, includes drafts/rejected |
| GET | `/seller/orders` · `/seller/orders/:id` | 🏪 | only own `seller_orders` |
| POST | `/seller/orders/:id/status` | 🏪 | `{status, note?}`; transition table enforced |
| GET | `/seller/analytics?range=7d|30d|90d` | 🏪 | sales/orders series, top products, revenue |
| GET | `/seller/reviews` | 🏪 | reviews of own products |

## 8. Admin (every route: 🛡 + audit-logged when it mutates)
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/dashboard` | revenue, orders, customers, sellers, pending applications/products, recent orders |
| GET | `/admin/users` · `/admin/users/:id` | search, role/status filters |
| POST | `/admin/users/:id/suspend` · `/reactivate` | reason required; revokes sessions |
| GET | `/admin/sellers` | status filter |
| POST | `/admin/sellers/:id/approve` · `/reject` | rejection reason |
| GET | `/admin/products` | all statuses |
| POST | `/admin/products/:id/approve` · `/reject` | moderation |
| GET/POST/PUT/DELETE | `/admin/categories` | with translations; delete blocked if products exist (409) |
| GET | `/admin/orders` · `/admin/orders/:id` | |
| POST | `/admin/orders/:id/cancel` · `/admin/seller-orders/:id/status` | override flow |
| GET | `/admin/payments` · POST `/admin/payments/:id/mark-cod-collected` · `/refund` | |
| CRUD | `/admin/delivery-zones` | fee, threshold, ETA, availability |
| CRUD | `/admin/coupons` | |
| CRUD | `/admin/banners` | |
| GET/PUT | `/admin/reviews` · `/admin/reviews/:id` | hide/unhide |
| GET | `/admin/reports/revenue|products|sellers|customers?from&to` | JSON; CSV export later |
| GET/PUT | `/admin/settings` | moderation toggle, tax rate, announcement |
| GET | `/admin/audit-logs` | |

## 9. Rate limits (initial)
Global 300/15 min/IP · `/auth/login` & `/auth/register` 5 failures/15 min/IP+identifier · `POST /orders` 10/min/user · uploads 20/10 min/user · `/newsletter` 5/hour/IP.

## 10. Validation highlights
- Quantity: integer 1–99 · prices ≥ 0, ≤ 2 decimals · IDs: positive integers (invalid → 400/404, never a DB error).
- Phone: `^(\+251|0)?[79]\d{8}$` → normalised to `+251…`.
- Passwords ≥ 8 chars; text inputs trimmed and length-capped; slugs generated server-side.
