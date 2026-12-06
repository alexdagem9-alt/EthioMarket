import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { ShoppingBag, Search, User, Menu, X, Heart, Globe, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../context/AppContext';
import { useFetch } from './ui';
import api from '../services/api';

export const Wordmark = () => (
  <span className="flex items-center gap-2.5 leading-none">
    <span className="w-8 h-8 rounded-lg bg-forest text-gold flex items-center justify-center font-stencil text-lg border border-gold/60 shrink-0">E</span>
    <span className="flex flex-col">
      <span className="stencil text-xl sm:text-2xl text-forest tracking-wide">Ethio Market</span>
      <span className="text-[11px] font-serif text-ink/70">ኢትዮ ማርኬት</span>
    </span>
  </span>
);

export default function Layout() {
  const { t, i18n } = useTranslation();
  const { user, cartCount, wishCount } = useApp();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const { data: home } = useFetch('/home');

  const topBanner = home?.banners?.find((b) => b.placement === 'top');
  const announcementText = (i18n.language === 'am' && topBanner?.title_am)
    ? topBanner.title_am
    : (home?.announcement || topBanner?.title_en || t('tagline'));

  const search = (e) => {
    e.preventDefault();
    nav(q.trim() ? `/products?q=${encodeURIComponent(q.trim())}` : '/products');
    setOpen(false);
  };
  const navCls = ({ isActive }) => `px-3 py-2 min-h-[44px] rounded-lg flex items-center font-semibold transition ${isActive ? 'bg-forest/10 text-forest' : 'text-ink/85 hover:bg-sack/40'}`;

  return (
    <div className="min-h-screen flex flex-col">
      <div className="bg-forest-deep text-cream text-center text-xs sm:text-sm py-2 px-3">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-center gap-2">
          <span>{announcementText}</span>
          <span className="hidden sm:inline opacity-40">·</span>
          <span className="hidden sm:inline text-gold/95 font-semibold">{t('slogan')}</span>
        </div>
      </div>

      <header className="bg-cream/95 backdrop-blur border-b border-ink/15 sticky top-0 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 flex items-center gap-3 h-16">
          <button className="md:hidden btn-ghost !px-2.5" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
          <Link to="/" aria-label={t('brand')} className="shrink-0"><Wordmark /></Link>

          <form onSubmit={search} className="hidden md:flex flex-1 max-w-md mx-4" role="search">
            <input
              className="input !rounded-r-none !border-r-0"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('nav.search')}
              aria-label={t('nav.search')}
            />
            <button className="btn-primary !rounded-l-none !px-4" aria-label="Search"><Search size={18} /></button>
          </form>

          <nav className="hidden md:flex items-center gap-1 ml-auto">
            <NavLink className={navCls} to="/products">{t('nav.shop')}</NavLink>
            {user?.role === 'seller' && <NavLink className={navCls} to="/seller">{t('nav.seller')}</NavLink>}
            {user?.role === 'admin' && <NavLink className={navCls} to="/admin">{t('nav.admin')}</NavLink>}
            {user?.role === 'customer' && <NavLink className={navCls} to="/sell">{t('nav.sell')}</NavLink>}
          </nav>

          <div className="flex items-center gap-1.5 ml-auto md:ml-1">
            <button
              className="btn-ghost !px-2.5 !min-h-[40px] text-xs font-bold"
              onClick={() => i18n.changeLanguage(i18n.language === 'en' ? 'am' : 'en')}
              aria-label="Language"
            >
              <Globe size={15} />
              <span>{i18n.language === 'en' ? 'አማ' : 'EN'}</span>
            </button>

            {(!user || user.role === 'customer') && (
              <Link to="/wishlist" className="btn-ghost !px-2.5 !min-h-[40px] relative" aria-label={t('nav.wishlist')}>
                <Heart size={18} />
                {wishCount > 0 && <span className="absolute -top-1 -right-1 bg-gold text-ink text-[11px] font-bold min-w-[19px] h-[19px] px-1 rounded-full flex items-center justify-center">{wishCount}</span>}
              </Link>
            )}

            {user ? (
              <Link to="/account" className="btn-ghost !px-2.5 !min-h-[40px]" aria-label={t('nav.account')} title={user.fullName}>
                <User size={18} />
              </Link>
            ) : (
              <Link to="/login" className="btn-primary !min-h-[40px] !px-3.5 text-sm">{t('nav.login')}</Link>
            )}

            {(!user || user.role === 'customer') && (
              <Link to="/cart" className="btn-ghost !px-2.5 !min-h-[40px] relative" aria-label={t('nav.cart')}>
                <ShoppingBag size={18} />
                {cartCount > 0 && <span className="absolute -top-1 -right-1 bg-ember text-cream text-[11px] font-bold min-w-[19px] h-[19px] px-1 rounded-full flex items-center justify-center">{cartCount}</span>}
              </Link>
            )}
          </div>
        </div>

        {open && (
          <div className="md:hidden border-t border-ink/15 p-3 space-y-1.5 bg-cream shadow-lg">
            <form onSubmit={search} className="flex mb-2">
              <input className="input !rounded-r-none" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('nav.search')} />
              <button className="btn-primary !rounded-l-none !px-3"><Search size={18} /></button>
            </form>
            <NavLink className={navCls} to="/products" onClick={() => setOpen(false)}>{t('nav.shop')}</NavLink>
            {(!user || user.role === 'customer') && <NavLink className={navCls} to="/wishlist" onClick={() => setOpen(false)}>{t('nav.wishlist')}</NavLink>}
            {user?.role === 'customer' && <NavLink className={navCls} to="/account/orders" onClick={() => setOpen(false)}>{t('nav.orders')}</NavLink>}
            {user?.role === 'customer' && <NavLink className={navCls} to="/sell" onClick={() => setOpen(false)}>{t('nav.sell')}</NavLink>}
            {user?.role === 'seller' && <NavLink className={navCls} to="/seller" onClick={() => setOpen(false)}>{t('nav.seller')}</NavLink>}
            {user?.role === 'admin' && <NavLink className={navCls} to="/admin" onClick={() => setOpen(false)}>{t('nav.admin')}</NavLink>}
          </div>
        )}
      </header>

      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-6"><Outlet /></main>

      <footer className="bg-forest-deep text-cream mt-14">
        <div className="tilet" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10 grid gap-8 md:grid-cols-4">
          <div className="space-y-2">
            <span className="stencil text-2xl text-gold">Ethio Market</span>
            <p className="text-sm font-semibold">{t('slogan')}</p>
            <p className="text-xs opacity-75">{t('tagline')}</p>
          </div>
          <div className="space-y-2 text-sm">
            <h3 className="font-bold text-gold uppercase tracking-wider text-xs">{t('footer.explore')}</h3>
            <ul className="space-y-1.5 opacity-85">
              <li><Link to="/products" className="hover:underline">{t('nav.shop')}</Link></li>
              <li><Link to="/products?onSale=true" className="hover:underline">{t('home.offers')}</Link></li>
              <li><Link to="/wishlist" className="hover:underline">{t('nav.wishlist')}</Link></li>
              <li><Link to="/sell" className="hover:underline">{t('nav.sell')}</Link></li>
            </ul>
          </div>
          <div className="space-y-2 text-sm">
            <h3 className="font-bold text-gold uppercase tracking-wider text-xs">{t('footer.payments')}</h3>
            <p className="text-xs opacity-80 flex items-start gap-1.5">
              <ShieldCheck size={16} className="shrink-0 text-gold mt-0.5" />
              <span>{t('footer.paymentNote')}</span>
            </p>
          </div>
          <div className="space-y-2">
            <h3 className="font-bold text-gold uppercase tracking-wider text-xs">{t('home.newsletter')}</h3>
            <Newsletter />
          </div>
        </div>
        <div className="border-t border-cream/15 py-4 px-4 text-center text-xs opacity-70">
          © {new Date().getFullYear()} Ethio Market (ኢትዮ ማርኬት) · {t('home.sample')}
        </div>
      </footer>
    </div>
  );
}

function Newsletter() {
  const { t, i18n } = useTranslation();
  const [email, setEmail] = useState('');
  const [done, setDone] = useState(false);
  const [err, setErr] = useState('');
  const go = async (e) => {
    e.preventDefault();
    setErr('');
    try { await api.post('/newsletter', { email, locale: i18n.language }); setDone(true); }
    catch { setErr(t('common.error')); }
  };
  if (done) return <p className="text-sm text-gold font-semibold">{t('home.subscribed')}</p>;
  return (
    <form onSubmit={go} className="space-y-2">
      <div className="flex gap-2">
        <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('home.email')} aria-label={t('home.email')} className="input !bg-cream text-ink text-sm" />
        <button className="btn-gold !px-3.5 text-sm shrink-0">{t('home.subscribe')}</button>
      </div>
      {err && <p className="text-xs text-ember">{err}</p>}
    </form>
  );
}
