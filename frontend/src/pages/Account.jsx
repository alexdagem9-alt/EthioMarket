import { useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Trash2, Check, KeyRound, User } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { useApp } from '../context/AppContext';
import { Field, Badge, useFetch, Spinner } from '../components/ui';

const REGIONS = ['Addis Ababa', 'Dire Dawa', 'Oromia', 'Amhara', 'Sidama', 'Tigray', 'Central Ethiopia', 'South Ethiopia', 'Harari', 'Afar', 'Somali', 'Benishangul-Gumuz', 'Gambela', 'South West Ethiopia'];

export default function Account() {
  const { t, i18n } = useTranslation();
  const { user, setUser, logout, notify, explain } = useApp();
  const [addrRev, setAddrRev] = useState(0);
  const { data: addresses, loading } = useFetch(user ? '/users/me/addresses' : null, {}, [addrRev]);

  const [prof, setProf] = useState({ fullName: user.fullName || '', phone: user.phone || '' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [addr, setAddr] = useState({ label: '', fullName: user.fullName || '', phone: user.phone || '', region: 'Addis Ababa', city: 'Addis Ababa', subCity: '', addressLine: '', instructions: '' });

  const saveProfile = async (e) => {
    e.preventDefault();
    try {
      const r = await api.patch('/users/me', { ...prof, phone: prof.phone || undefined, locale: i18n.language });
      setUser(r.data.data);
      notify('✓');
    } catch (er) { notify(explain(er), 'err'); }
  };

  const changePw = async (e) => {
    e.preventDefault();
    try {
      await api.post('/auth/change-password', pw);
      setPw({ currentPassword: '', newPassword: '' });
      notify('✓');
    } catch (er) { notify(explain(er), 'err'); }
  };

  const addAddr = async (e) => {
    e.preventDefault();
    try {
      await api.post('/users/me/addresses', addr);
      setAddr({ label: '', fullName: user.fullName || '', phone: user.phone || '', region: 'Addis Ababa', city: 'Addis Ababa', subCity: '', addressLine: '', instructions: '' });
      setAddrRev((x) => x + 1);
      notify('✓');
    } catch (er) { notify(explain(er), 'err'); }
  };

  const setDefaultAddr = async (id) => {
    try { await api.post(`/users/me/addresses/${id}/default`, {}); setAddrRev((x) => x + 1); }
    catch (er) { notify(explain(er), 'err'); }
  };

  const deleteAddr = async (id) => {
    try { await api.delete(`/users/me/addresses/${id}`); setAddrRev((x) => x + 1); }
    catch (er) { notify(explain(er), 'err'); }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="parcel p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-full bg-forest text-cream flex items-center justify-center"><User size={22} /></div>
          <div>
            <h1 className="stencil text-2xl text-forest-deep">{user.fullName}</h1>
            <p className="text-sm text-ink/70">{user.email || user.phone} · <Badge>{user.role}</Badge></p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {user.role === 'customer' && <Link className="btn-ghost !min-h-[40px]" to="/account/orders">{t('nav.orders')}</Link>}
          {user.role === 'customer' && <Link className="btn-ghost !min-h-[40px]" to="/wishlist">{t('nav.wishlist')}</Link>}
          {user.role === 'seller' && <Link className="btn-primary !min-h-[40px]" to="/seller">{t('nav.seller')}</Link>}
          {user.role === 'admin' && <Link className="btn-primary !min-h-[40px]" to="/admin">{t('nav.admin')}</Link>}
          <button className="btn-ghost !min-h-[40px] text-ember" onClick={logout}>{t('nav.logout')}</button>
        </div>
      </div>

      <div className="grid md:grid-cols-2 gap-6">
        <form onSubmit={saveProfile} className="parcel p-5 space-y-3">
          <h2 className="stencil text-xl text-forest-deep">{t('account.profile')}</h2>
          <Field label={t('auth.fullName')}><input required className="input" value={prof.fullName} onChange={(e) => setProf({ ...prof, fullName: e.target.value })} /></Field>
          <Field label={t('checkout.phone')}><input className="input" placeholder="09XXXXXXXX" value={prof.phone} onChange={(e) => setProf({ ...prof, phone: e.target.value })} /></Field>
          <button className="btn-primary">{t('common.save')}</button>
        </form>

        <form onSubmit={changePw} className="parcel p-5 space-y-3">
          <h2 className="stencil text-xl text-forest-deep flex items-center gap-2"><KeyRound size={18} /> {t('account.security')}</h2>
          <Field label={t('account.currentPassword')}><input required type="password" className="input" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} /></Field>
          <Field label={t('account.newPassword')}><input required minLength={8} type="password" className="input" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} /></Field>
          <button className="btn-ghost">{t('account.updatePassword')}</button>
        </form>
      </div>

      {user.role === 'customer' && (
        <section className="parcel p-5 space-y-5">
          <h2 className="stencil text-xl text-forest-deep flex items-center gap-2"><MapPin size={18} /> {t('account.addresses')}</h2>
          {loading ? <Spinner /> : addresses?.length > 0 && (
            <div className="grid sm:grid-cols-2 gap-3">
              {addresses.map((a) => (
                <div key={a.id} className={`p-3.5 rounded-xl border ${a.is_default ? 'border-forest bg-forest/5' : 'border-ink/15'}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-sm">{a.label || a.city} {a.is_default && <Badge tone="leaf">{t('account.defaultAddr')}</Badge>}</p>
                      <p className="text-xs text-ink/75 mt-1">{a.full_name} · {a.phone}</p>
                      <p className="text-xs text-ink/75">{a.address_line}, {a.city}, {a.region}</p>
                    </div>
                    <div className="flex gap-1">
                      {!a.is_default && (
                        <button type="button" onClick={() => setDefaultAddr(a.id)} className="btn-ghost !min-h-[32px] !px-2 text-xs" title={t('account.makeDefault')}>
                          <Check size={14} />
                        </button>
                      )}
                      <button type="button" onClick={() => deleteAddr(a.id)} className="btn-ghost !min-h-[32px] !px-2 text-ember" aria-label={t('cart.remove')}>
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <form onSubmit={addAddr} className="grid sm:grid-cols-2 gap-3 border-t border-ink/10 pt-4">
            <h3 className="sm:col-span-2 font-bold text-sm">{t('account.addAddress')}</h3>
            <Field label={t('account.addrLabel')}><input className="input" placeholder="Home / Office" value={addr.label} onChange={(e) => setAddr({ ...addr, label: e.target.value })} /></Field>
            <Field label={t('checkout.fullName')}><input required className="input" value={addr.fullName} onChange={(e) => setAddr({ ...addr, fullName: e.target.value })} /></Field>
            <Field label={t('checkout.phone')}><input required className="input" placeholder="09XXXXXXXX" value={addr.phone} onChange={(e) => setAddr({ ...addr, phone: e.target.value })} /></Field>
            <Field label={t('checkout.region')}>
              <select className="input" value={addr.region} onChange={(e) => setAddr({ ...addr, region: e.target.value })}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select>
            </Field>
            <Field label={t('checkout.city')}><input required className="input" value={addr.city} onChange={(e) => setAddr({ ...addr, city: e.target.value })} /></Field>
            <Field label={t('checkout.line')}><input required className="input" value={addr.addressLine} onChange={(e) => setAddr({ ...addr, addressLine: e.target.value })} /></Field>
            <button className="btn-primary sm:col-span-2">{t('account.addAddress')}</button>
          </form>
        </section>
      )}
    </div>
  );
}
