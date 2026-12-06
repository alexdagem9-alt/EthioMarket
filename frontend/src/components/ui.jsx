import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Heart, Star, Package } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { etb } from '../utils/format';
import api from '../services/api';
import { useApp } from '../context/AppContext';

const TONES = ['#1F4D3A', '#8A5A2B', '#B5452B', '#6B8F4E', '#C99A2E', '#2A4F5C'];

export function Img({ src, name = '', fit = 'cover', className = '', hoverZoom = false }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => { setFailed(false); }, [src]);

  if (src && !failed) {
    const isContain = fit === 'contain';
    return (
      <div className={`overflow-hidden ${isContain ? 'bg-white p-3 flex items-center justify-center' : 'bg-sack/30'} ${className}`}>
        <img
          src={src}
          alt={name}
          loading="lazy"
          onError={() => setFailed(true)}
          className={`w-full h-full ${isContain ? 'object-contain' : 'object-cover'} ${hoverZoom ? 'transition-transform duration-500 ease-out group-hover:scale-105' : ''}`}
        />
      </div>
    );
  }
  const tone = TONES[(name.charCodeAt(0) || 0) % TONES.length];
  return (
    <div role="img" aria-label={name} className={`flex flex-col items-center justify-center gap-1 ${className}`} style={{ background: `linear-gradient(135deg, ${tone}, ${tone}cc)` }}>
      <Package className="text-cream/60" size={26} />
      <span className="stencil text-2xl text-cream/90">{[...name][0] || 'E'}</span>
    </div>
  );
}

export const Stars = ({ value = 0, count }) => (
  <span className="inline-flex items-center gap-0.5 text-sm" aria-label={`${value} / 5`}>
    {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={14} className={n <= Math.round(Number(value)) ? 'fill-gold text-gold' : 'text-ink/25'} />)}
    {count !== undefined && <span className="text-xs text-ink/60 ml-1">({count})</span>}
  </span>
);

export function Price({ price, original, big }) {
  const { i18n } = useTranslation();
  return (
    <span className="inline-flex items-baseline gap-2 flex-wrap">
      <span className={`price-tag ${big ? 'text-xl px-3 py-1' : 'text-sm'}`}>{etb(price, i18n.language)}</span>
      {original && <s className="text-ink/45 text-xs sm:text-sm tabular-nums">{etb(original, i18n.language)}</s>}
    </span>
  );
}

export function ProductCard({ p }) {
  const { t } = useTranslation();
  const { user, wishlistIds, toggleWishlist } = useApp();
  const nav = useNavigate();
  const saved = wishlistIds?.has(p.id);

  const onWish = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) return nav('/login');
    toggleWishlist(p.id);
  };

  return (
    <Link to={`/products/${p.slug}`} className="card-lift flex flex-col overflow-hidden group focus-visible:outline-gold">
      <div className="relative overflow-hidden">
        <Img src={p.image_url} name={p.name} fit={p.image_fit || 'cover'} hoverZoom className="w-full aspect-[4/3]" />
        {p.original_price && (
          <span className="absolute top-2.5 left-2.5 bg-ember text-cream text-xs font-bold px-2 py-0.5 rounded-md shadow-sm">
            −{Math.round((1 - p.price / p.original_price) * 100)}%
          </span>
        )}
        {(!user || user.role === 'customer') && (
          <button
            type="button"
            onClick={onWish}
            aria-label={t('product.wish')}
            className={`absolute top-2.5 right-2.5 w-9 h-9 rounded-full flex items-center justify-center border transition shadow-sm ${
              saved ? 'bg-ember text-cream border-ember' : 'bg-white/90 text-ink/75 border-ink/15 hover:bg-white hover:text-ember'
            }`}
          >
            <Heart size={16} className={saved ? 'fill-current' : ''} />
          </button>
        )}
        {Number(p.stock) === 0 && (
          <span className="absolute inset-x-0 bottom-0 bg-ink/80 text-cream text-center text-xs font-semibold py-1">
            {t('product.outOfStock')}
          </span>
        )}
      </div>
      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
        <div className="space-y-1">
          {p.category_name && <p className="text-[11px] uppercase tracking-wider font-semibold text-forest/80">{p.category_name}</p>}
          <h3 className="font-semibold text-sm sm:text-base leading-snug line-clamp-2 group-hover:text-forest transition-colors">{p.name}</h3>
          <Stars value={p.rating_avg} count={p.rating_count} />
        </div>
        <div className="space-y-1.5 pt-1">
          <Price price={p.price} original={p.original_price} />
          <p className="text-xs text-ink/60 truncate">
            {p.store_name}
            {p.is_demo && <span className="ml-1.5 text-[10px] border border-ink/25 rounded px-1 py-px">{t('common.demo')}</span>}
          </p>
        </div>
      </div>
    </Link>
  );
}

export const Spinner = () => {
  const { t } = useTranslation();
  return <div className="p-12 text-center text-ink/60" role="status">{t('common.loading')}</div>;
};

export const ErrorState = ({ msg }) => <p className="p-6 text-center text-ember font-semibold" role="alert">{msg}</p>;

export function useFetch(url, params, deps = []) {
  const { i18n } = useTranslation();
  const [state, set] = useState({ data: null, meta: null, loading: Boolean(url), error: null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!url) { set({ data: null, meta: null, loading: false, error: null }); return; }
    let off = false;
    set((s) => ({ ...s, loading: true, error: null }));
    api.get(url, { params })
      .then((r) => !off && set({ data: r.data.data, meta: r.data.meta, loading: false, error: null }))
      .catch((e) => !off && set({ data: null, meta: null, loading: false, error: e }));
    return () => { off = true; };
  }, [url, JSON.stringify(params), i18n.language, ...deps]);
  return state;
}

export const Field = ({ label, children }) => <label className="block"><span className="label">{label}</span>{children}</label>;

export const Badge = ({ children, tone = 'sack' }) => (
  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
    { sack: 'bg-sack/60 border-ink/20 text-ink', leaf: 'bg-leaf border-leaf text-white', ember: 'bg-ember border-ember text-cream', gold: 'bg-gold/30 border-gold text-ink' }[tone] || 'bg-sack/60 border-ink/20'
  }`}>{children}</span>
);

export const statusTone = (s) => ({ delivered: 'leaf', active: 'leaf', approved: 'leaf', cancelled: 'ember', rejected: 'ember', suspended: 'ember', hidden: 'ember', pending: 'sack' }[s] || 'gold');
