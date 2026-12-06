import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams, useNavigate } from 'react-router-dom';
import { Heart, SlidersHorizontal, X, ZoomIn, ChevronLeft, ChevronRight, Store, Truck, RotateCcw } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { ProductCard, Spinner, ErrorState, useFetch, Img, Price, Stars, Field } from '../components/ui';
import { useApp } from '../context/AppContext';
import { date } from '../utils/format';

export function ProductList() {
  const { t } = useTranslation();
  const { explain } = useApp();
  const [sp, setSp] = useSearchParams();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const p = Object.fromEntries(sp);
  const page = Number(p.page) || 1;
  const { data, meta, loading, error } = useFetch('/products', { ...p, page, limit: 12 });
  const { data: cats } = useFetch('/categories');

  const set = (k, v) => {
    const n = new URLSearchParams(sp);
    v === '' || v === false || v == null ? n.delete(k) : n.set(k, v);
    if (k !== 'page') n.delete('page');
    setSp(n);
  };
  const clearAll = () => setSp({});

  const activeCat = cats?.find((c) => c.slug === p.category);
  const hasFilters = Boolean(p.q || p.category || p.minPrice || p.maxPrice || p.minRating || p.inStock || p.onSale || p.store);

  const filterForm = (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="stencil text-xl text-forest-deep">{t('list.filters')}</h2>
        {hasFilters && (
          <button type="button" onClick={clearAll} className="text-xs font-semibold text-ember hover:underline inline-flex items-center gap-1">
            <RotateCcw size={12} /> {t('list.clear')}
          </button>
        )}
      </div>

      <Field label={t('list.category')}>
        <select className="input" value={p.category || ''} onChange={(e) => set('category', e.target.value)}>
          <option value="">{t('list.all')}</option>
          {cats?.filter((c) => !c.parent_id).map((c) => <option key={c.id} value={c.slug}>{c.name}</option>)}
        </select>
      </Field>

      <div className="grid grid-cols-2 gap-2">
        <Field label={t('list.min')}>
          <input className="input" type="number" min="0" value={p.minPrice || ''} onChange={(e) => set('minPrice', e.target.value)} />
        </Field>
        <Field label={t('list.max')}>
          <input className="input" type="number" min="0" value={p.maxPrice || ''} onChange={(e) => set('maxPrice', e.target.value)} />
        </Field>
      </div>

      <Field label={t('list.minRating')}>
        <select className="input" value={p.minRating || ''} onChange={(e) => set('minRating', e.target.value)}>
          <option value="">{t('list.all')}</option>
          <option value="4">4★ & up</option>
          <option value="3">3★ & up</option>
        </select>
      </Field>

      <label className="flex items-center gap-2.5 min-h-[40px] cursor-pointer text-sm font-medium">
        <input type="checkbox" className="w-4 h-4 accent-forest" checked={p.inStock === 'true'} onChange={(e) => set('inStock', e.target.checked ? 'true' : '')} />
        {t('list.inStock')}
      </label>
      <label className="flex items-center gap-2.5 min-h-[40px] cursor-pointer text-sm font-medium">
        <input type="checkbox" className="w-4 h-4 accent-forest" checked={p.onSale === 'true'} onChange={(e) => set('onSale', e.target.checked ? 'true' : '')} />
        {t('list.onSale')}
      </label>
    </div>
  );

  return (
    <div className="space-y-6">
      {activeCat && (
        <div className="relative overflow-hidden rounded-2xl border border-ink/15 min-h-[150px] flex items-center bg-forest-deep">
          <img src={activeCat.image_url || `/images/categories/${activeCat.slug}.jpg`} alt={activeCat.name} className="absolute inset-0 w-full h-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-r from-forest-deep/95 via-forest-deep/70 to-transparent" />
          <div className="relative z-10 p-6 text-cream">
            <p className="text-xs uppercase tracking-wider text-gold font-bold">{t('list.category')}</p>
            <h1 className="stencil text-3xl md:text-4xl">{activeCat.name}</h1>
          </div>
        </div>
      )}

      <div className="grid md:grid-cols-4 gap-6">
        <aside className="hidden md:block md:col-span-1 parcel p-4 self-start sticky top-20" aria-label={t('list.filters')}>
          {filterForm}
        </aside>

        {filtersOpen && (
          <div className="fixed inset-0 z-40 md:hidden bg-ink/50 flex justify-end" onClick={() => setFiltersOpen(false)}>
            <div className="w-80 max-w-full bg-cream h-full p-5 overflow-y-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex justify-end mb-2">
                <button className="btn-ghost !px-2 !min-h-[36px]" onClick={() => setFiltersOpen(false)} aria-label="Close"><X size={18} /></button>
              </div>
              {filterForm}
            </div>
          </div>
        )}

        <section className="md:col-span-3 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              {!activeCat && (
                <h1 className="stencil text-2xl md:text-3xl text-forest-deep">
                  {p.q ? `“${p.q}”` : p.store ? p.store.replace(/-/g, ' ') : t('list.title')}
                </h1>
              )}
              {meta && <p className="text-xs text-ink/60 mt-0.5">{t('list.resultsCount', { count: meta.total })}</p>}
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button type="button" className="md:hidden btn-ghost !min-h-[40px] !px-3 text-sm" onClick={() => setFiltersOpen(true)}>
                <SlidersHorizontal size={16} /> {t('list.filters')}
              </button>
              <select className="input !w-auto !min-h-[40px] text-sm" aria-label={t('list.sort')} value={p.sort || 'newest'} onChange={(e) => set('sort', e.target.value)}>
                {['newest', 'popular', 'price_asc', 'price_desc', 'rating'].map((s) => <option key={s} value={s}>{t(`list.sorts.${s}`)}</option>)}
              </select>
            </div>
          </div>

          {loading ? <Spinner /> : error ? <ErrorState msg={explain(error)} /> : data.length === 0 ? (
            <div className="parcel p-10 text-center space-y-3">
              <p className="text-ink/70">{t('list.none')}</p>
              {hasFilters && <button onClick={clearAll} className="btn-ghost">{t('list.clear')}</button>}
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
              {data.map((x) => <ProductCard key={x.id} p={x} />)}
            </div>
          )}

          {meta && meta.totalPages > 1 && (
            <div className="flex justify-center items-center gap-3 pt-2">
              <button className="btn-ghost !min-h-[40px]" disabled={page <= 1} onClick={() => set('page', page - 1)}>{t('list.prev')}</button>
              <span className="text-sm font-semibold tabular-nums px-2">{page} / {meta.totalPages}</span>
              <button className="btn-ghost !min-h-[40px]" disabled={page >= meta.totalPages} onClick={() => set('page', page + 1)}>{t('list.next')}</button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function ProductDetail() {
  const { slug } = useParams();
  const { t, i18n } = useTranslation();
  const { user, loadCart, wishlistIds, toggleWishlist, notify, explain } = useApp();
  const nav = useNavigate();

  const { data: p, loading, error } = useFetch(`/products/${slug}`);
  const [vid, setVid] = useState(null);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [imgIdx, setImgIdx] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const [revRev, setRevRev] = useState(0);

  const { data: reviews } = useFetch(p ? `/products/${p.id}/reviews` : null, {}, [p?.id, revRev]);

  useEffect(() => {
    setImgIdx(0);
    setQty(1);
    setZoomOpen(false);
    if (p?.variants?.length) setVid(p.variants[0].id);
  }, [p?.id]);

  if (loading || (!p && !error)) return <Spinner />;
  if (error) return <ErrorState msg={explain(error)} />;

  const gallery = p.images?.length ? p.images : (p.image_url ? [{ id: 0, url: p.image_url, alt_en: p.name }] : []);
  const activeImg = gallery[imgIdx] || gallery[0];
  const v = p.variants.find((x) => x.id === vid) || p.variants[0];
  const out = !v || v.stock_quantity < 1;
  const saved = wishlistIds?.has(p.id);
  const fit = p.image_fit || 'cover';

  const add = async () => {
    if (!user) return nav('/login');
    if (user.role !== 'customer') return;
    setBusy(true);
    try {
      await api.post('/cart/items', { variantId: v.id, quantity: qty });
      await loadCart();
      notify(t('product.added'));
    } catch (e) { notify(explain(e), 'err'); }
    finally { setBusy(false); }
  };

  const wish = () => {
    if (!user) return nav('/login');
    toggleWishlist(p.id);
  };

  return (
    <div className="space-y-12">
      <nav className="text-xs sm:text-sm text-ink/65 flex items-center gap-1.5 flex-wrap">
        <Link to="/" className="hover:underline">{t('brand')}</Link>
        <span>/</span>
        <Link to={`/products?category=${p.category_slug}`} className="hover:underline">{p.category_name || p.category_slug}</Link>
        <span>/</span>
        <span className="text-ink font-semibold truncate">{p.name}</span>
      </nav>

      <div className="grid md:grid-cols-2 gap-8 items-start">
        {/* Multi-image Gallery + Zoom */}
        <div className="space-y-3">
          <div className="parcel overflow-hidden relative group">
            <button
              type="button"
              onClick={() => activeImg && setZoomOpen(true)}
              className="w-full block focus-visible:outline-gold"
              aria-label={t('product.zoom')}
            >
              <Img src={activeImg?.url} name={p.name} fit={fit} className="w-full aspect-square" />
            </button>
            {activeImg && (
              <button
                type="button"
                onClick={() => setZoomOpen(true)}
                aria-label={t('product.zoom')}
                className="absolute bottom-3 right-3 bg-white/90 hover:bg-white text-ink border border-ink/20 rounded-full p-2.5 shadow-md transition"
              >
                <ZoomIn size={18} />
              </button>
            )}
            {gallery.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setImgIdx((imgIdx - 1 + gallery.length) % gallery.length)}
                  aria-label={t('list.prev')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 bg-white/85 hover:bg-white rounded-full p-2 shadow border border-ink/15"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={() => setImgIdx((imgIdx + 1) % gallery.length)}
                  aria-label={t('list.next')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 bg-white/85 hover:bg-white rounded-full p-2 shadow border border-ink/15"
                >
                  <ChevronRight size={18} />
                </button>
              </>
            )}
          </div>

          {gallery.length > 1 && (
            <div className="grid grid-cols-5 sm:grid-cols-6 gap-2.5">
              {gallery.map((img, i) => (
                <button
                  key={img.id ?? i}
                  type="button"
                  onClick={() => setImgIdx(i)}
                  className={`rounded-lg overflow-hidden border-2 transition ${i === imgIdx ? 'border-forest ring-2 ring-gold/50' : 'border-ink/15 opacity-75 hover:opacity-100'}`}
                >
                  <Img src={img.url} name={p.name} fit={fit} className="w-full aspect-square" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Product Details */}
        <div className="space-y-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-forest">{p.category_name || p.category_slug}</p>
            <h1 className="font-serif text-3xl md:text-4xl font-bold leading-tight mt-1">{p.name}</h1>
            <div className="mt-2 flex items-center gap-3 flex-wrap">
              <Stars value={p.rating_avg} count={p.rating_count} />
              {p.sold_count > 0 && <span className="text-xs text-ink/60">· {p.sold_count} {t('product.sold')}</span>}
            </div>
          </div>

          <Price price={v?.price ?? p.price} original={p.original_price && !v?.price_override ? p.original_price : null} big />

          <p className="whitespace-pre-line text-ink/85 leading-relaxed">{p.description}</p>

          {p.variants.length > 1 && (
            <Field label={t('product.variant')}>
              <select className="input" value={vid || ''} onChange={(e) => setVid(Number(e.target.value))}>
                {p.variants.map((x) => <option key={x.id} value={x.id}>{Object.values(x.option_values).join(' / ') || x.sku}</option>)}
              </select>
            </Field>
          )}

          <p className={`text-sm font-semibold ${out ? 'text-ember' : v.stock_quantity <= 5 ? 'text-ember' : 'text-leaf'}`}>
            {out ? t('product.outOfStock') : v.stock_quantity <= 5 ? t('product.lowStock', { count: v.stock_quantity }) : t('product.inStock', { count: v.stock_quantity })}
          </p>

          {(!user || user.role === 'customer') ? (
            <div className="flex gap-3 items-end flex-wrap">
              <Field label={t('product.qty')}>
                <div className="inline-flex items-center border border-ink/25 rounded-lg bg-white overflow-hidden">
                  <button type="button" className="px-3 h-[42px] font-bold hover:bg-sack/40" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
                  <input
                    className="w-14 h-[42px] text-center font-semibold border-x border-ink/15 focus:outline-none"
                    type="number"
                    min="1"
                    max={Math.min(99, v?.stock_quantity || 1)}
                    value={qty}
                    onChange={(e) => setQty(Math.max(1, Math.min(v?.stock_quantity || 99, Number(e.target.value) || 1)))}
                  />
                  <button type="button" className="px-3 h-[42px] font-bold hover:bg-sack/40" onClick={() => setQty(Math.min(v?.stock_quantity || 99, qty + 1))}>+</button>
                </div>
              </Field>
              <button className="btn-primary flex-1 min-w-[170px]" disabled={out || busy} onClick={add}>{t('product.addToCart')}</button>
              <button
                type="button"
                className={`btn-ghost ${saved ? '!border-ember !text-ember bg-ember/5' : ''}`}
                onClick={wish}
              >
                <Heart size={18} className={saved ? 'fill-current' : ''} />
                {saved ? t('product.savedWish') : t('product.wish')}
              </button>
            </div>
          ) : (
            <p className="text-xs text-ink/65 parcel p-3 bg-sack/25">{t('product.customerOnly')}</p>
          )}

          <div className="parcel p-4 space-y-2 text-sm bg-cream/60">
            <div className="flex items-center gap-2">
              <Store size={16} className="text-forest shrink-0" />
              <span>{t('product.soldBy')}: </span>
              <Link className="font-bold text-forest hover:underline" to={`/products?store=${p.store_slug}`}>{p.store_name}</Link>
              <span className="text-xs text-ink/60">({p.store_city}, {p.store_region})</span>
              {p.store_is_demo && <span className="text-[10px] border border-ink/25 rounded px-1">{t('common.demo')}</span>}
            </div>
            <div className="flex items-center gap-2 text-xs text-ink/70">
              <Truck size={15} className="text-forest shrink-0" />
              <span>{t('product.deliveryNote')}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Reviews */}
      <section className="space-y-4">
        <h2 className="stencil text-2xl text-forest-deep">{t('product.reviews')}</h2>
        {reviews && Array.isArray(reviews) && reviews.length > 0 ? (
          <ul className="grid md:grid-cols-2 gap-3">
            {reviews.map((r) => (
              <li key={r.id} className="parcel p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <Stars value={r.rating} />
                  <span className="text-xs text-ink/60">{date(r.created_at, i18n.language)}</span>
                </div>
                {r.title && <p className="font-bold text-sm">{r.title}</p>}
                <p className="text-sm text-ink/80">{r.body}</p>
                <p className="text-xs text-ink/60">{r.author}{r.is_demo && ` · ${t('common.demo')}`}</p>
              </li>
            ))}
          </ul>
        ) : <p className="text-ink/60 text-sm">{t('product.noReviews')}</p>}
        <ReviewForm productId={p.id} onSubmitted={() => setRevRev((x) => x + 1)} />
      </section>

      {p.related?.length > 0 && (
        <section>
          <h2 className="stencil text-2xl text-forest-deep mb-4">{t('product.related')}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">{p.related.map((x) => <ProductCard key={x.id} p={x} />)}</div>
        </section>
      )}

      {/* Lightbox Image Zoom Modal */}
      {zoomOpen && activeImg && (
        <div className="fixed inset-0 z-50 bg-ink/85 flex items-center justify-center p-4" onClick={() => setZoomOpen(false)}>
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Close"
            className="absolute top-4 right-4 bg-white text-ink rounded-full p-2.5 shadow-lg"
          >
            <X size={20} />
          </button>
          <div className="max-w-3xl w-full max-h-[88vh] flex items-center justify-center relative" onClick={(e) => e.stopPropagation()}>
            <img src={activeImg.url} alt={p.name} className="max-h-[84vh] w-auto max-w-full rounded-xl shadow-2xl object-contain bg-white" />
            {gallery.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => setImgIdx((imgIdx - 1 + gallery.length) % gallery.length)}
                  className="absolute left-2 bg-white/90 rounded-full p-2 shadow"
                  aria-label={t('list.prev')}
                >
                  <ChevronLeft size={20} />
                </button>
                <button
                  type="button"
                  onClick={() => setImgIdx((imgIdx + 1) % gallery.length)}
                  className="absolute right-2 bg-white/90 rounded-full p-2 shadow"
                  aria-label={t('list.next')}
                >
                  <ChevronRight size={20} />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ReviewForm({ productId, onSubmitted }) {
  const { t } = useTranslation();
  const { user, notify, explain } = useApp();
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ rating: 5, title: '', body: '' });
  if (user?.role !== 'customer') return null;
  const send = async (e) => {
    e.preventDefault();
    try {
      await api.post(`/products/${productId}/reviews`, { ...f, rating: Number(f.rating) });
      notify('✓');
      setOpen(false);
      setF({ rating: 5, title: '', body: '' });
      onSubmitted?.();
    } catch (er) { notify(explain(er), 'err'); }
  };
  return !open ? (
    <button className="btn-ghost" onClick={() => setOpen(true)}>{t('product.writeReview')}</button>
  ) : (
    <form onSubmit={send} className="parcel p-4 space-y-3 max-w-lg">
      <Field label={t('product.rating')}>
        <select className="input" value={f.rating} onChange={(e) => setF({ ...f, rating: e.target.value })}>
          {[5, 4, 3, 2, 1].map((n) => <option key={n}>{n}</option>)}
        </select>
      </Field>
      <Field label={t('product.reviewTitle')}>
        <input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={120} />
      </Field>
      <Field label={t('product.reviewBody')}>
        <textarea className="input" rows="3" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} maxLength={2000} />
      </Field>
      <div className="flex gap-2">
        <button className="btn-primary">{t('product.submit')}</button>
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{t('common.cancel')}</button>
      </div>
    </form>
  );
}
