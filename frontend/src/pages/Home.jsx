import { Link } from 'react-router-dom';
import { ArrowRight, MapPin, ShieldCheck, Sparkles, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ProductCard, Spinner, ErrorState, Img } from '../components/ui';
import { useFetch } from '../components/ui';
import { useApp } from '../context/AppContext';

function SectionRow({ title, subtitle, items, to = '/products', t }) {
  if (!items?.length) return null;
  return (
    <section className="mt-14">
      <div className="flex flex-wrap items-end justify-between gap-2 mb-5">
        <div>
          <h2 className="stencil text-2xl md:text-3xl text-forest-deep">{title}</h2>
          {subtitle && <p className="text-sm text-ink/65 mt-0.5">{subtitle}</p>}
        </div>
        <Link to={to} className="inline-flex items-center gap-1 text-sm font-semibold text-forest hover:underline">
          {t('home.viewAll')} <ArrowRight size={15} />
        </Link>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {items.map((p) => <ProductCard key={p.id} p={p} />)}
      </div>
    </section>
  );
}

export default function Home() {
  const { t, i18n } = useTranslation();
  const { data, loading, error } = useFetch('/home');
  const { explain } = useApp();
  if (loading) return <Spinner />;
  if (error) return <ErrorState msg={explain(error)} />;

  const cats = (data.categories || []).filter((c) => !c.parent_id);
  const promo = data.banners?.find((b) => b.placement === 'home');
  const lang = i18n.language;

  return (
    <div>
      {/* Large Photographic Ethiopian Hero Section */}
      <section className="relative overflow-hidden rounded-2xl border border-ink/15 min-h-[420px] md:min-h-[490px] flex items-center shadow-md bg-forest-deep">
        <img
          src="/images/hero/ethiopia-market-hero.jpg"
          alt="Ethiopian highlands coffee ceremony and traditional artisan crafts"
          className="absolute inset-0 w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-forest-deep/95 via-forest-deep/80 to-forest-deep/20" />
        <div className="relative z-10 p-6 sm:p-10 md:p-14 max-w-2xl text-cream space-y-5">
          <span className="inline-flex items-center gap-1.5 bg-gold/95 text-ink text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-full">
            <Sparkles size={13} /> {t('slogan')}
          </span>
          <h1 className="stencil text-3xl sm:text-5xl md:text-6xl leading-[1.06] text-cream drop-shadow">
            {t('home.headline1')}
            <br />
            <span className="text-gold">{t('home.headline2')}</span>
          </h1>
          <p className="text-sm sm:text-base text-cream/90 max-w-lg leading-relaxed">
            {t('home.heroDesc')}
          </p>
          <div className="flex flex-wrap gap-3 pt-1">
            <Link to="/products" className="btn-gold">
              {t('home.shopNow')} <ArrowRight size={17} />
            </Link>
            <a href="#categories" className="btn !bg-cream/15 !text-cream !border-cream/40 hover:!bg-cream/25 backdrop-blur-sm">
              {t('home.exploreCategories')}
            </a>
          </div>
        </div>
      </section>

      <div className="tilet mt-8 rounded-full" />

      {/* Featured Categories with Photographs */}
      <section id="categories" className="mt-12 scroll-mt-20">
        <div className="flex flex-wrap items-end justify-between gap-2 mb-5">
          <div>
            <h2 className="stencil text-2xl md:text-3xl text-forest-deep">{t('home.categories')}</h2>
            <p className="text-sm text-ink/65 mt-0.5">{t('home.categoriesSub')}</p>
          </div>
          <Link to="/products" className="inline-flex items-center gap-1 text-sm font-semibold text-forest hover:underline">
            {t('list.all')} <ArrowRight size={15} />
          </Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5">
          {cats.map((c) => (
            <Link
              key={c.id}
              to={`/products?category=${c.slug}`}
              className="group relative rounded-xl overflow-hidden border border-ink/15 aspect-[4/3] shadow-sm hover:shadow-md transition"
            >
              <Img src={c.image_url || `/images/categories/${c.slug}.jpg`} name={c.name} hoverZoom className="w-full h-full" />
              <div className="absolute inset-0 bg-gradient-to-t from-forest-deep/90 via-forest-deep/30 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-3 text-cream">
                <p className="font-bold text-sm leading-tight line-clamp-2">{c.name}</p>
                <p className="text-[11px] text-gold/95 mt-0.5">{t('home.itemsCount', { count: c.product_count })}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Trending Products */}
      <SectionRow title={t('home.trending')} subtitle={t('home.trendingSub')} items={(data.trending || data.featured).slice(0, 4)} to="/products?sort=rating" t={t} />

      {/* Best Selling Products */}
      <SectionRow title={t('home.best')} subtitle={t('home.bestSub')} items={data.bestSelling.slice(0, 4)} to="/products?sort=popular" t={t} />

      {/* Special Offers & Photographic Promo Banner */}
      {(promo || data.offers?.length > 0) && (
        <section className="mt-14 space-y-6">
          {promo && (
            <div className="relative overflow-hidden rounded-2xl border border-ink/15 min-h-[220px] flex items-center bg-forest-deep shadow-md">
              <img
                src={promo.image_url || '/images/banners/harvest-promo.jpg'}
                alt={promo.title_en}
                className="absolute inset-0 w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-forest-deep/95 via-forest-deep/75 to-transparent" />
              <div className="relative z-10 p-6 md:p-10 max-w-xl text-cream space-y-3">
                <span className="inline-block bg-ember text-cream text-xs font-bold uppercase tracking-wider px-2.5 py-1 rounded">
                  {t('home.offers')}
                </span>
                <h2 className="stencil text-2xl md:text-4xl leading-tight">
                  {lang === 'am' && promo.title_am ? promo.title_am : promo.title_en}
                </h2>
                {(promo.subtitle_en || promo.subtitle_am) && (
                  <p className="text-sm text-cream/85">{lang === 'am' && promo.subtitle_am ? promo.subtitle_am : promo.subtitle_en}</p>
                )}
                <Link to={promo.link_url || '/products?onSale=true'} className="btn-gold">
                  {t('home.shopOffers')} <ArrowRight size={16} />
                </Link>
              </div>
            </div>
          )}

          {data.offers?.length > 0 && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {data.offers.map((p) => <ProductCard key={p.id} p={p} />)}
            </div>
          )}
        </section>
      )}

      {/* New Arrivals */}
      <SectionRow title={t('home.new')} subtitle={t('home.newSub')} items={data.newArrivals.slice(0, 4)} to="/products?sort=newest" t={t} />

      {/* Ethiopian Local Products Showcase */}
      <SectionRow
        title={t('home.localShowcase')}
        subtitle={t('home.localShowcaseSub')}
        items={(data.localShowcase || data.featured).slice(0, 4)}
        to="/products?category=crafts"
        t={t}
      />

      {/* Featured Sellers */}
      <section className="mt-14">
        <div className="flex flex-wrap items-end justify-between gap-2 mb-5">
          <div>
            <h2 className="stencil text-2xl md:text-3xl text-forest-deep">{t('home.makers')}</h2>
            <p className="text-sm text-ink/65 mt-0.5">{t('home.makersSub')}</p>
          </div>
          <Link to="/sell" className="text-sm font-semibold text-forest hover:underline">{t('nav.sell')}</Link>
        </div>
        <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {data.stores.map((s) => (
            <Link key={s.slug} to={`/products?store=${s.slug}`} className="card-lift overflow-hidden group flex flex-col">
              <Img src={s.banner_url || `/images/stores/${s.slug}.jpg`} name={s.name} hoverZoom className="w-full h-36" />
              <div className="p-4 flex-1 flex flex-col justify-between gap-2">
                <div>
                  <h3 className="font-serif font-bold text-base group-hover:text-forest">{s.name}</h3>
                  <p className="text-xs text-ink/65 flex items-center gap-1 mt-0.5"><MapPin size={12} /> {s.city}, {s.region}</p>
                  <p className="text-xs text-ink/75 mt-2 line-clamp-2">{s.description}</p>
                </div>
                {s.is_demo && <span className="self-start text-[10px] border border-ink/25 rounded px-1.5 py-0.5 text-ink/65">{t('home.sample')}</span>}
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Customer Reviews */}
      {data.featuredReviews?.length > 0 && (
        <section className="mt-14">
          <div className="mb-5">
            <h2 className="stencil text-2xl md:text-3xl text-forest-deep">{t('home.customerReviews')}</h2>
            <p className="text-sm text-ink/65 mt-0.5">{t('home.customerReviewsSub')}</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {data.featuredReviews.slice(0, 4).map((r) => (
              <Link key={r.id} to={`/products/${r.product_slug}`} className="card-lift p-4 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex gap-0.5">
                      {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={14} className={n <= r.rating ? 'fill-gold text-gold' : 'text-ink/20'} />)}
                    </span>
                    <ShieldCheck size={15} className="text-leaf" />
                  </div>
                  {r.title && <h3 className="font-bold text-sm leading-snug">{r.title}</h3>}
                  <p className="text-xs text-ink/75 line-clamp-3">“{r.body}”</p>
                </div>
                <div className="flex items-center gap-2.5 pt-2 border-t border-ink/10">
                  <Img src={r.product_image} name={r.product_name} className="w-10 h-10 rounded-lg shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{r.product_name}</p>
                    <p className="text-[11px] text-ink/60 truncate">{r.author}{r.is_demo ? ` · ${t('common.demo')}` : ''}</p>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
