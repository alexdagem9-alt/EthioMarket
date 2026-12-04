# Development Roadmap

Complexity: **S** ≈ 1–3 days · **M** ≈ 4–7 days · **L** ≈ 1–2 weeks · **XL** ≈ 2+ weeks (solo developer pace, part-time study schedule not assumed — scale to your availability). Every phase ends with: tests run and reported honestly → docs updated → git tag/commit → **your approval**.

| Phase | Name | Size | Why that size |
|---|---|---|---|
| 1 | Planning & architecture | S | This document set |
| 2 | Foundation | M | Two apps, DB pool, migration runner, env validation, security middleware, CI |
| 3 | Auth & users | M | Cookies + refresh rotation + RBAC + addresses are fiddly but bounded |
| 4 | Products & categories | L | Translations, variants, uploads, search, filters, moderation |
| 5 | Cart, wishlist, coupons, checkout | XL | Transactions, stock, idempotency, multi-seller split — highest-risk logic |
| 6 | Payment & delivery | M | Adapter pattern, COD, mock sandbox, zones, status engine |
| 7 | Customer frontend | XL | Largest UI surface, bilingual, 3D layer, responsive |
| 8 | Seller dashboard | L | CRUD + analytics + ownership tests |
| 9 | Admin dashboard | L | Many screens, mostly CRUD; reports |
| 10 | Testing & security hardening | M | Gap-filling, e2e, security pass, performance |
| 11 | Deployment | S–M | Hosting, env, CORS/cookies, docs |

---

### Phase 2 — Foundation (M)
- `backend/` Express app: env validation, pg Pool, `query()` + `withTransaction()`, error handler, helmet, cors, rate limit, request id, pino.
- `database/` migration runner + `001_extensions_and_helpers`.
- `frontend/` Vite + Tailwind + Router + i18next shell with EN/AM switch and design tokens; fonts self-hosted.
- GitHub Actions CI (lint + tests with Postgres service).
- **Exit:** `/api/health` hits the DB; frontend renders in EN and AM; CI green; `.env.example` complete.
- *Task needing you:* choose image sourcing approach (own photos, licensed stock, or placeholders until real sellers upload) — no scraping other marketplaces.

### Phase 3 — Auth & users (M)
- Register/login/logout/refresh/me/change-password; email **or** phone identifier; bcrypt; refresh rotation + reuse detection; RBAC middleware; account suspension; addresses CRUD; seller application endpoint.
- Frontend auth pages + `AuthContext` + route guards.
- **Exit tests:** wrong password, expired token, refresh reuse, suspended user blocked, customer calling admin route → 403, rate limit.

### Phase 4 — Products & categories (L)
- Migrations 003–004, category CRUD with translations, product CRUD with variants, upload pipeline (sniff → sharp → storage), search (trigram), filters/sort/pagination, moderation toggle, seller ownership.
- Seed: 10 categories, ~18 products × EN/AM, 4 demo sellers (all `is_demo`).
- **Exit tests:** seller A cannot edit/see seller B's product (404), invalid IDs, negative prices, oversized/disguised upload rejected, Amharic search returns results.

### Phase 5 — Shopping (XL)
- Cart (server-side, guest merge), wishlist, coupons, pricing service, checkout transaction, idempotency, stock claim/restore, multi-seller split, order read APIs.
- **Exit tests:** concurrent checkout of last unit (exactly one wins), duplicate submit returns same order, tampered client price ignored, coupon limits under concurrency, cancel restores stock.

### Phase 6 — Payment & delivery (M)
- Provider interface + COD + mock + stubs; webhook endpoint with signature verification (mock signs with a dev secret); delivery zones & fee calc; status transition engine; tracking timeline API.
- **Exit tests:** forged callback rejected, replayed event ignored, amount mismatch rejected, COD paid only after delivery confirmation.

### Phase 7 — Customer frontend (XL) — suggested sub-steps
7a design system + layout + i18n polish · 7b home (with 3D hero) · 7c listing/filters/search · 7d product page (+ optional 3D turntable) · 7e cart drawer & cart page · 7f multi-step checkout · 7g account & tracking · 7h responsive/a11y pass at 360/768/1280 in EN+AM.
- **Exit:** Playwright happy path on mobile viewport; Lighthouse performance target agreed (≥ 80 mobile on mid-tier emulation); 3D fallback verified with 3D disabled.

### Phase 8 — Seller dashboard (L)
Overview, product manager (variants, images), orders inbox + status updates, analytics (Recharts), store settings, reviews. **Exit:** permission tests for every seller route.

### Phase 9 — Admin dashboard (L)
Overview, users, seller approvals, product moderation, categories, orders/payments, delivery zones, coupons, banners, reviews, reports, settings, audit log viewer. **Exit:** permission tests for every admin route; every mutation appears in `audit_logs`.

### Phase 10 — Testing & security (M)
Coverage review against the brief's lists (§16), OWASP-style pass (auth, access control, injection, upload, rate limits, headers), dependency audit, load sanity test on checkout, a11y pass, fix list.

### Phase 11 — Deployment (S–M)
Supabase DB + Render API + Vercel/Netlify frontend on one registrable domain; production env docs; migration on deploy; CORS/cookie verification; backups note; README finalisation with screenshots.

---

## Git workflow
- `main` always deployable; one branch per phase/sub-step (`phase-4-products`).
- Conventional commits (`feat(auth): …`, `fix(orders): …`); tag at each approved phase (`v0.3-auth`).

## Out of scope for v1 (listed for honesty)
Real Telebirr/CBE Birr integration · live courier tracking · SMS/email delivery · multi-currency · seller payouts/commissions accounting · returns/refund workflow beyond status · mobile app · advanced Amharic search (stemming/synonyms).
