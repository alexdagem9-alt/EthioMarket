import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Trash2, Heart, MapPin, ShieldAlert, Truck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api, { errorCode } from '../services/api';
import { useApp } from '../context/AppContext';
import { Img, Spinner, ErrorState, Field, Badge, statusTone, useFetch, Price } from '../components/ui';
import { etb, newKey, date } from '../utils/format';

function CartQty({ value, onCommit, label }) {
  const [val, setVal] = useState(String(value));
  useEffect(() => { setVal(String(value)); }, [value]);
  const commit = (next) => {
    const n = Math.trunc(Number(next));
    if (!Number.isInteger(n) || n < 1 || n > 99) { setVal(String(value)); return; }
    if (n !== value) onCommit(n);
    else setVal(String(value));
  };
  return (
    <input
      type="number"
      min="1"
      max="99"
      className="input !w-20 text-center"
      aria-label={label}
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={() => commit(val)}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(val); } }}
    />
  );
}

export function Cart() {
  const { t, i18n } = useTranslation();
  const { user, cart, setCart, loadCart, explain, notify } = useApp();
  const lang = i18n.language;
  if (!user) return <div className="text-center p-10 parcel max-w-md mx-auto"><p>{t('cart.signin')}</p><Link className="btn-primary mt-4" to="/login">{t('nav.login')}</Link></div>;
  const upd = async (id, q) => { try { setCart((await api.put(`/cart/items/${id}`, { quantity: q })).data.data); } catch (e) { notify(explain(e), 'err'); loadCart(); } };
  const rm = async (id) => { try { setCart((await api.delete(`/cart/items/${id}`)).data.data); } catch (e) { notify(explain(e), 'err'); loadCart(); } };
  const hasUnavailable = cart.items.some((i) => !i.available);
  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="stencil text-3xl text-forest-deep mb-4">{t('cart.title')}</h1>
      {cart.items.length === 0 ? (
        <div className="parcel p-10 text-center space-y-3">
          <p className="text-ink/70">{t('cart.empty')}</p>
          <Link to="/products" className="btn-primary">{t('home.shopNow')}</Link>
        </div>
      ) : (
        <>
          <ul className="space-y-3">
            {cart.items.map((i) => (
              <li key={i.id} className="parcel p-3.5 flex gap-3.5 items-center">
                <Img src={i.image_url} name={i.name} className="w-20 h-20 rounded-lg shrink-0" />
                <div className="flex-1 min-w-0">
                  <Link to={`/products/${i.slug}`} className="font-semibold hover:text-forest hover:underline">{i.name}</Link>
                  <p className="text-sm text-ink/70">{etb(i.unit_price, lang)} · {i.store_name}</p>
                  {!i.available && <p className="text-ember text-sm font-semibold">{t('cart.unavailable')}</p>}
                </div>
                <CartQty value={i.quantity} onCommit={(q) => upd(i.id, q)} label={t('product.qty')} />
                <button className="btn-ghost !px-2.5" onClick={() => rm(i.id)} aria-label={t('cart.remove')}><Trash2 size={18} /></button>
              </li>
            ))}
          </ul>
          <div className="parcel p-4 mt-4 flex flex-wrap items-center justify-between gap-3">
            <span className="font-semibold text-lg">{t('cart.subtotal')}: <b className="tabular-nums text-forest">{etb(cart.subtotal, lang)}</b></span>
            {hasUnavailable
              ? <span className="text-sm text-ember font-semibold">{t('cart.unavailable')}</span>
              : <Link to="/checkout" className="btn-primary">{t('cart.checkout')}</Link>}
          </div>
        </>
      )}
    </div>
  );
}

export function Wishlist() {
  const { t } = useTranslation();
  const { user, toggleWishlist } = useApp();
  const [rev, setRev] = useState(0);
  const { data, loading } = useFetch(user?.role === 'customer' ? '/wishlist' : null, {}, [rev]);

  if (!user) return <div className="text-center p-10 parcel max-w-md mx-auto"><p>{t('wishlist.signin')}</p><Link className="btn-primary mt-4" to="/login">{t('nav.login')}</Link></div>;
  if (loading) return <Spinner />;

  const rm = async (id) => {
    await toggleWishlist(id);
    setRev((r) => r + 1);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <h1 className="stencil text-3xl text-forest-deep">{t('nav.wishlist')}</h1>
      {!data?.length ? (
        <div className="parcel p-10 text-center space-y-3">
          <Heart className="mx-auto text-ink/30" size={32} />
          <p className="text-ink/70">{t('wishlist.empty')}</p>
          <Link to="/products" className="btn-primary">{t('home.shopNow')}</Link>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          {data.map((p) => (
            <div key={p.id} className="card-lift overflow-hidden flex flex-col">
              <Link to={`/products/${p.slug}`} className="block"><Img src={p.image_url} name={p.name} className="w-full aspect-[4/3]" /></Link>
              <div className="p-3.5 flex-1 flex flex-col justify-between gap-2">
                <Link to={`/products/${p.slug}`} className="font-semibold hover:text-forest line-clamp-2">{p.name}</Link>
                <div className="flex items-center justify-between gap-2">
                  <Price price={p.price} />
                  <button type="button" onClick={() => rm(p.id)} className="btn-ghost !min-h-[36px] !px-2.5 text-ember" aria-label={t('cart.remove')}>
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

const REGIONS = ['Addis Ababa', 'Dire Dawa', 'Oromia', 'Amhara', 'Sidama', 'Tigray', 'Central Ethiopia', 'South Ethiopia', 'Harari', 'Afar', 'Somali', 'Benishangul-Gumuz', 'Gambela', 'South West Ethiopia'];

export function Checkout() {
  const { t, i18n } = useTranslation();
  const { user, cart, loadCart, explain, notify } = useApp();
  const lang = i18n.language;
  const key = useRef(newKey());
  const { data: addrs } = useFetch(user ? '/users/me/addresses' : null);
  const { data: zones } = useFetch('/delivery/regions');
  const { data: providers } = useFetch('/payments/providers');

  const [f, setF] = useState({ fullName: user?.fullName || '', phone: user?.phone || '', region: 'Addis Ababa', city: 'Addis Ababa', addressLine: '', notes: '' });
  const [pay, setPay] = useState('cod');
  const [coupon, setCoupon] = useState('');
  const [cp, setCp] = useState(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);

  useEffect(() => {
    const def = addrs?.find((a) => a.is_default) || addrs?.[0];
    if (def) {
      setF((prev) => prev.addressLine ? prev : ({
        ...prev,
        fullName: def.full_name || prev.fullName,
        phone: def.phone || prev.phone,
        region: def.region || prev.region,
        city: def.city || prev.city,
        addressLine: def.address_line || prev.addressLine,
        notes: def.instructions || prev.notes,
      }));
    } else if (user) {
      setF((prev) => ({ ...prev, fullName: prev.fullName || user.fullName || '', phone: prev.phone || user.phone || '' }));
    }
  }, [user, addrs]);

  const zone = useMemo(() => {
    if (!zones) return null;
    const city = (f.city || '').trim().toLowerCase();
    return zones.find((z) => z.region === f.region && z.city && z.city.toLowerCase() === city)
      || zones.find((z) => z.region === f.region && z.city === null)
      || zones.find((z) => z.region === f.region);
  }, [zones, f.region, f.city]);
  const zoneAvailable = Boolean(zone && zone.is_available);
  const sub = Number(cart.subtotal);
  const free = zoneAvailable && zone.free_delivery_threshold !== null && sub >= Number(zone.free_delivery_threshold);
  const fee = !zoneAvailable ? 0 : free ? 0 : Number(zone.fee);
  const disc = cp
    ? (cp.type === 'free_delivery'
      ? (cp.maxDiscount ? Math.min(fee, Number(cp.maxDiscount)) : fee)
      : Number(cp.discount))
    : 0;
  const total = Math.max(0, sub - disc + fee);

  const pickAddress = (a) => {
    setF((prev) => ({
      ...prev,
      fullName: a.full_name || prev.fullName,
      phone: a.phone || prev.phone,
      region: a.region || prev.region,
      city: a.city || prev.city,
      addressLine: a.address_line || prev.addressLine,
      notes: a.instructions || prev.notes,
    }));
  };

  const applyCoupon = async () => { try { setCp((await api.post('/coupons/validate', { code: coupon, region: f.region, city: f.city })).data.data); } catch (e) { setCp(null); notify(explain(e), 'err'); } };

  const place = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api.post('/orders', { address: { fullName: f.fullName, phone: f.phone, region: f.region, city: f.city, addressLine: f.addressLine }, paymentMethod: pay, couponCode: cp ? coupon : undefined, notes: f.notes }, { headers: { 'Idempotency-Key': key.current } });
      setDone(r.data.data);
      loadCart();
    } catch (er) {
      notify(explain(er), 'err');
      if (errorCode(er) === 'INSUFFICIENT_STOCK') loadCart();
    } finally { setBusy(false); }
  };

  if (done) return <Confirmation order={done} setOrder={setDone} />;
  if (!user) return <div className="text-center p-10"><Link className="btn-primary" to="/login">{t('nav.login')}</Link></div>;
  if (!cart.items.length) return <div className="text-center p-10 parcel max-w-md mx-auto"><p>{t('cart.empty')}</p><Link className="btn-primary mt-4" to="/products">{t('home.shopNow')}</Link></div>;
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <form onSubmit={place} className="grid md:grid-cols-5 gap-6">
      <div className="md:col-span-3 space-y-5">
        <h1 className="stencil text-3xl text-forest-deep">{t('checkout.title')}</h1>

        {addrs?.length > 0 && (
          <div className="parcel p-4 space-y-2">
            <p className="text-sm font-bold flex items-center gap-1.5 text-forest"><MapPin size={15} /> {t('checkout.savedAddresses')}</p>
            <div className="flex flex-wrap gap-2">
              {addrs.map((a) => (
                <button key={a.id} type="button" onClick={() => pickAddress(a)} className="btn-ghost !min-h-[36px] !px-3 text-xs">
                  {a.label || a.city}: {a.address_line}
                </button>
              ))}
            </div>
          </div>
        )}

        <fieldset className="parcel p-5 space-y-3">
          <legend className="stencil text-lg px-2 text-forest-deep">{t('checkout.address')}</legend>
          <Field label={t('checkout.fullName')}><input required className="input" value={f.fullName} onChange={set('fullName')} /></Field>
          <Field label={t('checkout.phone')}><input required className="input" inputMode="tel" placeholder="09XXXXXXXX" value={f.phone} onChange={set('phone')} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('checkout.region')}>
              <select className="input" value={f.region} onChange={set('region')}>{REGIONS.map((r) => <option key={r}>{r}</option>)}</select>
            </Field>
            <Field label={t('checkout.city')}><input required className="input" value={f.city} onChange={set('city')} /></Field>
          </div>
          {zoneAvailable ? (
            <p className="text-xs text-forest flex items-center gap-1.5">
              <Truck size={14} /> {t('checkout.etaDays', { min: zone.eta_min_days, max: zone.eta_max_days })}
              {zone.free_delivery_threshold && ` · ${t('checkout.freeOver', { amount: etb(zone.free_delivery_threshold, lang) })}`}
            </p>
          ) : (
            <p className="text-xs text-ember">{t('errors.DELIVERY_UNAVAILABLE')}</p>
          )}
          <Field label={t('checkout.line')}><input required className="input" value={f.addressLine} onChange={set('addressLine')} /></Field>
          <Field label={t('checkout.notes')}><input className="input" value={f.notes} onChange={set('notes')} maxLength={300} /></Field>
        </fieldset>

        <fieldset className="parcel p-5 space-y-2.5">
          <legend className="stencil text-lg px-2 text-forest-deep">{t('checkout.payment')}</legend>
          {(providers || [
            { id: 'cod', enabled: true, mode: 'live', labelEn: t('checkout.cod'), labelAm: t('checkout.cod') },
            { id: 'mock', enabled: true, mode: 'sandbox', labelEn: t('checkout.mock'), labelAm: t('checkout.mock') },
          ]).map((pv) => (
            <label
              key={pv.id}
              className={`flex gap-3 items-center p-3 rounded-lg border transition ${
                pv.enabled
                  ? (pay === pv.id ? 'border-forest bg-forest/5 cursor-pointer' : 'border-ink/15 hover:bg-sack/30 cursor-pointer')
                  : 'border-ink/10 bg-sack/20 opacity-65 cursor-not-allowed'
              }`}
            >
              <input type="radio" className="w-4 h-4 accent-forest" disabled={!pv.enabled} checked={pay === pv.id} onChange={() => pv.enabled && setPay(pv.id)} />
              <div className="flex-1 text-sm">
                <span className="font-semibold">{lang === 'am' ? pv.labelAm : pv.labelEn}</span>
                {pv.requiresMerchantCredentials && (
                  <p className="text-xs text-ink/60 flex items-center gap-1 mt-0.5"><ShieldAlert size={12} /> {t('checkout.providerPending')}</p>
                )}
              </div>
            </label>
          ))}
          {pay === 'mock' && <p className="bg-gold/25 border border-gold rounded-lg p-2.5 text-xs font-semibold">{t('checkout.mockNote')}</p>}
        </fieldset>
      </div>

      <aside className="md:col-span-2 parcel p-5 space-y-3 self-start sticky top-20">
        <h2 className="font-bold text-base border-b border-ink/10 pb-2">{t('cart.title')}</h2>
        <ul className="text-sm space-y-1.5">
          {cart.items.map((i) => <li key={i.id} className="flex justify-between gap-2"><span>{i.quantity} × {i.name}</span><span className="tabular-nums font-medium">{etb(i.line_total, lang)}</span></li>)}
        </ul>
        <div className="flex gap-2 pt-2">
          <input className="input" placeholder={t('checkout.coupon')} value={coupon} onChange={(e) => { setCoupon(e.target.value); setCp(null); }} />
          <button type="button" className="btn-ghost shrink-0" onClick={applyCoupon}>{t('checkout.apply')}</button>
        </div>
        <dl className="space-y-1.5 border-t border-ink/15 pt-3 text-sm tabular-nums">
          <div className="flex justify-between"><dt>{t('cart.subtotal')}</dt><dd>{etb(sub, lang)}</dd></div>
          {cp && <div className="flex justify-between text-leaf font-semibold"><dt>{t('checkout.discount')}</dt><dd>−{etb(disc, lang)}</dd></div>}
          <div className="flex justify-between"><dt>{t('checkout.delivery')}</dt><dd>{free ? t('checkout.free') : etb(fee, lang)}</dd></div>
          <div className="flex justify-between text-lg font-bold border-t border-ink/15 pt-2 text-forest-deep"><dt>{t('checkout.total')}</dt><dd>{etb(total, lang)}</dd></div>
        </dl>
        <p className="text-xs text-ink/60">{t('checkout.vatNote')}</p>
        <button className="btn-primary w-full" disabled={busy || !zoneAvailable}>{busy ? t('checkout.placing') : t('checkout.place')}</button>
      </aside>
    </form>
  );
}

function Confirmation({ order, setOrder }) {
  const { t, i18n } = useTranslation();
  const { notify, explain } = useApp();
  const resolve = async (outcome) => {
    try {
      await api.post(`/payments/mock/${order.payment.id}/resolve`, { outcome });
      setOrder((await api.get(`/orders/${order.id}`)).data.data);
    } catch (e) { notify(explain(e), 'err'); }
  };
  return (
    <div className="max-w-xl mx-auto parcel p-8 text-center space-y-4">
      <h1 className="stencil text-3xl text-forest">{t('checkout.thanks')}</h1>
      <p>{t('checkout.orderNo')}: <b className="tabular-nums">{order.orderNumber}</b></p>
      <p className="tabular-nums text-2xl font-bold text-forest-deep">{etb(order.grandTotal, i18n.language)}</p>
      <p>{t('orders.payment')}: <Badge tone={order.payment.status === 'successful' ? 'leaf' : 'gold'}>{order.payment.provider === 'cod' ? t('checkout.cod') : 'TEST'} · {order.payment.status}</Badge></p>
      {order.payment.provider === 'mock' && order.payment.status === 'pending' && (
        <div className="flex gap-2 justify-center pt-1">
          <button className="btn-primary" onClick={() => resolve('success')}>{t('checkout.payNow')}</button>
          <button className="btn-ghost" onClick={() => resolve('fail')}>{t('checkout.failPay')}</button>
        </div>
      )}
      <div className="pt-2"><Link className="btn-ghost" to={`/account/orders/${order.id}`}>{t('orders.timeline')}</Link></div>
    </div>
  );
}

export function Orders() {
  const { t, i18n } = useTranslation();
  const { explain } = useApp();
  const { data, loading, error } = useFetch('/orders');
  if (loading) return <Spinner />;
  if (error) return <ErrorState msg={explain(error)} />;
  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <h1 className="stencil text-3xl text-forest-deep">{t('orders.title')}</h1>
      {!data?.length ? <p className="parcel p-8 text-center text-ink/70">{t('orders.none')}</p> : (
        <ul className="space-y-3">
          {data.map((o) => (
            <li key={o.id}>
              <Link to={`/account/orders/${o.id}`} className="card-lift p-4 flex justify-between items-center">
                <div>
                  <b className="tabular-nums text-forest-deep">{o.order_number}</b>
                  <p className="text-sm text-ink/65">{date(o.created_at, i18n.language)}</p>
                </div>
                <div className="text-right">
                  <Badge tone={statusTone(o.status)}>{t(`orders.statuses.${o.status}`)}</Badge>
                  <p className="tabular-nums font-bold mt-1">{etb(o.grand_total, i18n.language)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function OrderDetail({ id }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { notify, explain } = useApp();
  const [n, setN] = useState(0);
  const { data: o, loading, error } = useFetch(`/orders/${id}`, {}, [n]);
  if (loading) return <Spinner />;
  if (error) return <ErrorState msg={explain(error)} />;
  if (!o) return <Spinner />;
  const cancel = async () => { try { await api.post(`/orders/${id}/cancel`); setN(n + 1); } catch (e) { notify(explain(e), 'err'); } };
  const resolveMock = async (outcome) => { try { await api.post(`/payments/mock/${o.payment.id}/resolve`, { outcome }); setN(n + 1); } catch (e) { notify(explain(e), 'err'); } };
  const canCancel = !['shipped', 'out_for_delivery', 'delivered', 'cancelled'].includes(o.status) && o.packages.every((p) => !['shipped', 'out_for_delivery', 'delivered'].includes(p.status));

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div className="flex flex-wrap justify-between gap-2 items-center">
        <h1 className="stencil text-2xl text-forest-deep">{o.orderNumber}</h1>
        <Badge tone={statusTone(o.status)}>{t(`orders.statuses.${o.status}`)}</Badge>
      </div>
      {o.packages.map((p) => (
        <section key={p.id} className="parcel p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t('orders.package')} {p.store_name}</h2>
            <Badge tone={statusTone(p.status)}>{t(`orders.statuses.${p.status}`)}</Badge>
          </div>
          <ul className="text-sm space-y-1">
            {p.items.map((i) => (
              <li key={i.id} className="flex justify-between gap-2">
                <Link to={`/products/${i.product_id}`} className="hover:underline">
                  {i.quantity} × {i.name}{i.variant ? ` (${i.variant})` : ''}
                </Link>
                <span className="tabular-nums">{etb(i.line_total, lang)}</span>
              </li>
            ))}
          </ul>
          <ol className="border-l-2 border-gold pl-3 space-y-1 text-sm" aria-label={t('orders.timeline')}>
            {p.history.map((h, k) => <li key={k}><span className="font-medium">{t(`orders.statuses.${h.to_status}`)}</span> <span className="text-ink/60">· {date(h.created_at, lang)}</span></li>)}
          </ol>
        </section>
      ))}
      <div className="parcel p-4 tabular-nums space-y-1.5 text-sm">
        <div className="flex justify-between"><span>{t('cart.subtotal')}</span><span>{etb(o.subtotal, lang)}</span></div>
        {Number(o.discountTotal) > 0 && <div className="flex justify-between text-leaf"><span>{t('checkout.discount')}</span><span>−{etb(o.discountTotal, lang)}</span></div>}
        <div className="flex justify-between"><span>{t('checkout.delivery')}</span><span>{etb(o.deliveryFee, lang)}</span></div>
        <div className="flex justify-between font-bold text-base border-t border-ink/15 pt-2"><span>{t('checkout.total')}</span><span>{etb(o.grandTotal, lang)}</span></div>
        <p className="text-xs text-ink/70 pt-1">{t('orders.payment')}: {o.payment?.provider === 'cod' ? t('checkout.cod') : 'TEST'} · {o.payment?.status}</p>
        {o.payment?.provider === 'mock' && o.payment?.status === 'pending' && o.status !== 'cancelled' && (
          <div className="flex gap-2 pt-2">
            <button type="button" className="btn-primary !min-h-[38px] text-xs" onClick={() => resolveMock('success')}>{t('checkout.payNow')}</button>
            <button type="button" className="btn-ghost !min-h-[38px] text-xs" onClick={() => resolveMock('fail')}>{t('checkout.failPay')}</button>
          </div>
        )}
      </div>
      {canCancel && <button className="btn-ghost text-ember" onClick={cancel}>{t('orders.cancel')}</button>}
    </div>
  );
}
