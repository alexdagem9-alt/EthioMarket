# Design Direction — "Merkato Ledger"

> Goal: look like a designed product with a point of view, not an AI template with Ethiopian words dropped in. This is a proposal (Decision D9). If you have a site or mood you want it to resemble, tell me and I will adapt the concept before Phase 7. I should not copy another marketplace's layout or assets; I can match its *feeling*.

## 1. The idea

A real Ethiopian market is **tactile**: burlap coffee sacks with stencilled lettering, woven *mesob* baskets, hand-lettered price boards, tilet embroidery on cotton, clay *jebena* pots. The interface borrows that material language instead of generic "clean SaaS" cards:

- **Stencil + ledger typography.** Big stencil-style display headings (like sack markings) for category names and section titles; calm readable text for everything else.
- **Price-board details.** Prices shown like market price tags: a notched tag shape, ETB in small caps beside the number.
- **Woven grid.** A subtle basket-weave / tilet-cross pattern used sparingly as section dividers, empty-state art and card borders, never as wallpaper.
- **Paper and cloth surfaces.** Warm cream paper background with slight grain, product cards that feel like labelled parcels (tape corner, stamped label) rather than floating glass cards.

## 2. Anti-"AI look" rules (checklist for every screen)
1. No purple/blue gradients, no glassmorphism blobs, no emoji as icons, no centred-everything hero with three identical feature cards.
2. Asymmetric layouts: oversized category typography overlapping product photos; uneven, editorial grids on the home page.
3. Real copy written for Ethiopian shoppers (e.g. "Fresh-roasted from Sidama" is a *claim* — only used if a seller states it; otherwise neutral descriptive copy). Amharic copy written in Amharic, not machine-translated word-for-word — needs a native review pass (you are a fluent speaker, so you can own this).
4. One accent used boldly instead of five used timidly.
5. Limited, purposeful motion; respect `prefers-reduced-motion`.
6. Photography does the heavy lifting; product images share a consistent crop, background and light.
7. Every empty/error/loading state is designed (woven-pattern skeletons, a lost-jebena illustration for 404).

## 3. Palette (tokens)

| Token | Hex (starting point) | Use |
|---|---|---|
| `--forest` | `#1F4D3A` | primary actions, header band |
| `--forest-deep` | `#14342A` | footers, dark sections |
| `--gold` | `#C99A2E` | highlights, price tags, active states |
| `--ember` | `#B5452B` | sale/urgent only (earthy red, not flag red) |
| `--cream` | `#F6EFE2` | page background |
| `--sack` | `#D9C6A0` | burlap surfaces, borders |
| `--ink` | `#1E1B16` | text |
| `--leaf` | `#6B8F4E` | success/stock |

Flag colours appear only as a thin tri-band detail in the footer/logo lockup, never as large fills. Contrast ratios to be checked ≥ 4.5:1 for text.

## 4. Typography
- **Amharic/Ethiopic:** Noto Sans Ethiopic (UI), Noto Serif Ethiopic (editorial headings). Self-hosted, subsetted, `font-display: swap`.
- **Latin display:** a stencil/slab display face for section titles (licensed OFL, e.g. from Google Fonts — final pick during Phase 7a); **Latin UI:** a humanist sans.
- Amharic needs ~10–15 % more line height than Latin; tokens defined per language (`lang="am"` switches them).
- Prices in tabular figures for aligned columns.

## 5. The 3D layer (Decision D6)

3D should *sell products*, not decorate. Three placements, in priority order:

| Where | What | Notes |
|---|---|---|
| **Home hero** | A slowly rotating clay **jebena** with a few drifting coffee beans, lit warm; moves subtly with pointer/gyroscope | The brand mascot object. One scene, ~1 draw-call-light model |
| **Product page (selected products)** | 360° **turntable viewer** for objects that benefit: jebena, coffee set, baskets, leather bag | Sellers can optionally upload a `.glb`; otherwise the normal photo gallery |
| **Cards & sections** | CSS-3D only (tilt on hover, parallax layers, folded-corner label) | No WebGL cost |

Technology: `three` + `@react-three/fiber` + `@react-three/drei`, in a separate lazy chunk.

**Performance & access safeguards (non-negotiable, because many users are on mid-range Android over mobile data):**
- Loaded only after first paint, when idle, and only if: WebGL available, `navigator.connection.saveData` is false, effective connection is not 2G/slow-3G, device memory ≥ 4 GB (if reported), and `prefers-reduced-motion` is not set.
- Otherwise show a high-quality **static poster** (same composition) — the page looks complete either way.
- Models: glTF/GLB, Draco-compressed, **≤ 500 KB** each, textures ≤ 1024 px; render on demand (`frameloop="demand"`) when not interacting; pause when off-screen.
- 3D is never required to complete a task (buy button, gallery, etc. all work without it).

**Where the models come from:** I can't generate photoreal scanned models from here. Options: model simple stylised objects in Blender (jebena is a good beginner-friendly lathe shape — you could do it), use CC0/licensed models, or commission. I'd start with one stylised jebena and one bean cluster. *(Please tell me which route you prefer.)*

## 6. Key screen concepts
- **Home:** announcement strip → header (stencil wordmark ETHIO MARKET + ኢትዮ ማርኬት) → hero with 3D jebena on a cream "paper" panel, large staggered Amharic/English headline → category "sack tags" (stencil names, counts, image) in an uneven grid → featured products as labelled parcels → "From the makers" seller stories → price-board "offers" strip → why-shop band → newsletter → footer with woven border.
- **Listing:** left filter rail (bottom sheet on mobile) styled like a ledger sidebar; sort as segmented control; sticky filter chips.
- **Product:** large gallery or turntable, price tag, variant pickers as stamped chips, delivery estimate box, seller card, reviews with demo-data marker where applicable.
- **Checkout:** a stepper drawn as a thread through five stitched knots; one decision per step on mobile; persistent order summary.
- **Dashboards:** calmer, denser, same tokens; charts in forest/gold; mobile-friendly tables that collapse to cards.

## 7. Logo & assets to create
Wordmark lockup (EN + Amharic), favicon, woven pattern tile (SVG, tiny), tilet-cross divider, empty-state illustrations (cart, wishlist, orders, 404), OG image. All vector/SVG to keep weight low.

## 8. Accessibility
Visible focus rings, 44 px touch targets, language attribute switching (`lang="am"`), colour never the sole signal (status uses icon + text), full keyboard checkout, alt text in both languages.
