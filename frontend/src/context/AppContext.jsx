import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import api, { errorCode } from '../services/api';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const { t, i18n } = useTranslation();
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [cart, setCart] = useState({ items: [], subtotal: '0.00' });
  const [wishlistIds, setWishlistIds] = useState(() => new Set());
  const [toast, setToast] = useState(null);

  const notify = useCallback((msg, kind = 'ok') => {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const explain = useCallback((e) => t(`errors.${errorCode(e)}`, { defaultValue: t('common.error') }), [t]);

  const loadCart = useCallback(async () => {
    try { setCart((await api.get('/cart')).data.data); }
    catch { setCart({ items: [], subtotal: '0.00' }); }
  }, []);

  const loadWishlist = useCallback(async () => {
    try {
      const { data } = await api.get('/wishlist');
      setWishlistIds(new Set((data.data || []).map((w) => w.id)));
    } catch { setWishlistIds(new Set()); }
  }, []);

  const toggleWishlist = useCallback(async (productId) => {
    if (user?.role !== 'customer') return false;
    const saved = wishlistIds.has(productId);
    try {
      if (saved) {
        await api.delete(`/wishlist/${productId}`);
        setWishlistIds((prev) => { const next = new Set(prev); next.delete(productId); return next; });
        notify(t('wishlist.removed', { defaultValue: 'Removed from wishlist' }));
      } else {
        await api.post('/wishlist', { productId });
        setWishlistIds((prev) => new Set(prev).add(productId));
        notify(t('wishlist.saved', { defaultValue: 'Saved to wishlist' }));
      }
      return true;
    } catch (e) {
      notify(explain(e), 'err');
      return false;
    }
  }, [user, wishlistIds, notify, explain, t]);

  useEffect(() => {
    api.get('/auth/me').then((r) => { setUser(r.data.data); }).catch(() => {}).finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (user?.role === 'customer') { loadCart(); loadWishlist(); }
    else { setCart({ items: [], subtotal: '0.00' }); setWishlistIds(new Set()); }
  }, [user, i18n.language, loadCart, loadWishlist]);

  const logout = async () => { await api.post('/auth/logout').catch(() => {}); setUser(null); };
  const cartCount = cart.items.reduce((s, i) => s + i.quantity, 0);
  const wishCount = wishlistIds.size;

  return (
    <Ctx.Provider value={{ user, setUser, ready, logout, cart, setCart, loadCart, cartCount, wishlistIds, loadWishlist, toggleWishlist, wishCount, notify, explain }}>
      {children}
      {toast && (
        <div role="status" className={`fixed bottom-4 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-xl shadow-lg border font-semibold ${toast.kind === 'err' ? 'bg-ember border-ember text-cream' : 'bg-forest border-forest-deep text-cream'}`}>
          {toast.msg}
        </div>
      )}
    </Ctx.Provider>
  );
}
