import { useState } from 'react';
import { NavLink, Link } from 'react-router-dom';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Edit2, Trash2, Upload, Plus, Eye, Package } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { useApp } from '../context/AppContext';
import { Spinner, ErrorState, Field, Badge, statusTone, useFetch, Img } from '../components/ui';
import { etb, date } from '../utils/format';

export const Stat = ({ label, value }) => (
  <div className="parcel p-4">
    <p className="text-xs sm:text-sm text-ink/70">{label}</p>
    <p className="stencil text-2xl sm:text-3xl tabular-nums text-forest-deep mt-1">{value}</p>
  </div>
);

export const Tabs = ({ items }) => (
  <nav className="flex gap-1 mb-6 overflow-x-auto border-b border-ink/15 pb-px">
    {items.map(([to, label]) => (
      <NavLink
        key={to}
        end={to.split('/').length === 2}
        to={to}
        className={({ isActive }) => `px-4 py-2.5 min-h-[44px] rounded-t-lg font-semibold text-sm whitespace-nowrap transition ${isActive ? 'bg-forest text-cream' : 'text-ink/75 hover:bg-sack/50'}`}
      >
        {label}
      </NavLink>
    ))}
  </nav>
);

export const Table = ({ head, children }) => (
  <div className="overflow-x-auto parcel">
    <table className="w-full text-sm">
      <thead className="bg-sack/50 text-left text-xs uppercase tracking-wider text-ink/75">
        <tr>{head.map((h) => <th key={h} className="p-3">{h}</th>)}</tr>
      </thead>
      <tbody className="divide-y divide-ink/10">{children}</tbody>
    </table>
  </div>
);

export function SellerApply() {
  const { t } = useTranslation();
  const { user, notify, explain } = useApp();
  const [f, setF] = useState({ businessName: '', businessType: '', phone: '', region: '', city: '', description: '' });
  const [sent, setSent] = useState(false);
  const { data: me } = useFetch('/auth/me', {}, [sent]);
  const status = me?.seller?.status;

  if (user?.role === 'seller') return <p className="p-8"><Link className="btn-primary" to="/seller">{t('nav.seller')}</Link></p>;
  if (status === 'pending' || sent) return <p className="parcel p-8 max-w-md mx-auto text-center font-semibold">{t('seller.pending')}</p>;
  if (status === 'rejected') return <p className="parcel p-8 max-w-md mx-auto text-center text-ember font-semibold">{t('seller.rejected')}: {me.seller.rejectionReason}</p>;

  const go = async (e) => {
    e.preventDefault();
    try { await api.post('/seller/apply', f); setSent(true); }
    catch (er) { notify(explain(er), 'err'); }
  };

  return (
    <form onSubmit={go} className="max-w-md mx-auto parcel p-6 space-y-3">
      <h1 className="stencil text-2xl text-forest-deep">{t('seller.apply')}</h1>
      <p className="text-sm text-ink/70">{t('seller.applyHint')}</p>
      <Field label={t('seller.business')}><input required className="input" value={f.businessName} onChange={(e) => setF({ ...f, businessName: e.target.value })} /></Field>
      <Field label={t('checkout.phone')}><input className="input" placeholder="09XXXXXXXX" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('checkout.region')}><input className="input" value={f.region} onChange={(e) => setF({ ...f, region: e.target.value })} /></Field>
        <Field label={t('checkout.city')}><input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
      </div>
      <Field label={t('seller.descEn')}><textarea className="input" rows="3" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      <button className="btn-primary w-full">{t('seller.apply')}</button>
    </form>
  );
}

export function Seller({ tab }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  return (
    <div>
      <h1 className="stencil text-3xl text-forest-deep mb-3">{t('nav.seller')}</h1>
      <Tabs items={[
        ['/seller', t('seller.overview')],
        ['/seller/products', t('seller.products')],
        ['/seller/orders', t('seller.orders')],
        ['/seller/store', t('seller.storeProfile')],
      ]} />
      {tab === 'overview' && <SellerOverview lang={lang} />}
      {tab === 'products' && <SellerProducts lang={lang} />}
      {tab === 'orders' && <SellerOrders lang={lang} />}
      {tab === 'store' && <SellerStore />}
    </div>
  );
}

function SellerOverview({ lang }) {
  const { t } = useTranslation();
  const { explain } = useApp();
  const { data: d, error } = useFetch('/seller/dashboard');
  const { data: a } = useFetch('/seller/analytics', { range: '30d' });
  if (error) return <ErrorState msg={explain(error)} />;
  if (!d) return <Spinner />;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Stat label={t('seller.revenue')} value={etb(d.revenue, lang)} />
        <Stat label={t('seller.orders')} value={d.orders} />
        <Stat label={t('seller.pendingOrders')} value={d.pendingOrders} />
        <Stat label={t('seller.products')} value={d.products} />
      </div>
      {a?.series?.length > 0 && (
        <div className="parcel p-4">
          <h2 className="font-semibold mb-2">{t('seller.analytics')}</h2>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={a.series.map((s) => ({ ...s, revenue: Number(s.revenue) }))}>
                <XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} /><Tooltip />
                <Bar dataKey="revenue" fill="#1F4D3A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      {a?.topProducts?.length > 0 && (
        <div className="parcel p-4 space-y-2">
          <h2 className="font-semibold">{t('seller.topProducts')}</h2>
          <ul className="divide-y divide-ink/10 text-sm">
            {a.topProducts.map((tp, i) => (
              <li key={i} className="py-2 flex justify-between">
                <span>{tp.name} ({tp.units})</span>
                <b className="tabular-nums">{etb(tp.revenue, lang)}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      {d.lowStock.length > 0 && (
        <div className="parcel p-4">
          <h2 className="font-semibold mb-2 text-ember">{t('seller.lowStock')}</h2>
          <ul className="text-sm space-y-1">{d.lowStock.map((v) => <li key={v.id}>{v.name} — <b className="text-ember">{v.stock_quantity}</b></li>)}</ul>
        </div>
      )}
    </div>
  );
}

const BLANK_PROD = { id: null, nameEn: '', nameAm: '', descriptionEn: '', descriptionAm: '', categoryId: '', basePrice: '', salePrice: '', stock: 0, imageFit: 'cover', images: [] };

function SellerProducts({ lang }) {
  const { t } = useTranslation();
  const { notify, explain } = useApp();
  const [n, setN] = useState(0);
  const { data: rows } = useFetch('/seller/products', {}, [n]);
  const { data: cats } = useFetch('/categories');
  const [f, setF] = useState(BLANK_PROD);
  const [urlInput, setUrlInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [stockProd, setStockProd] = useState(null);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const uploadFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const fd = new FormData();
      files.slice(0, 6).forEach((file) => fd.append('images', file));
      const { data } = await api.post('/seller/uploads', fd);
      const urls = (data.data?.files || []).map((x) => x.url);
      setF((prev) => ({ ...prev, images: [...prev.images, ...urls].slice(0, 8) }));
      notify(t('seller.uploaded'));
    } catch (er) { notify(explain(er), 'err'); }
    finally { setUploading(false); e.target.value = ''; }
  };

  const addImageUrl = () => {
    const u = urlInput.trim();
    if (!u) return;
    setF((prev) => ({ ...prev, images: prev.images.includes(u) ? prev.images : [...prev.images, u].slice(0, 8) }));
    setUrlInput('');
  };

  const editRow = (r) => {
    setF({
      id: r.id,
      nameEn: r.name || '',
      nameAm: r.name_am || '',
      descriptionEn: r.description_en || '',
      descriptionAm: r.description_am || '',
      categoryId: String(r.category_id || ''),
      basePrice: r.base_price || '',
      salePrice: r.sale_price || '',
      stock: r.stock || 0,
      imageFit: r.image_fit || 'cover',
      images: (r.images || []).map((i) => i.url),
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const save = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        nameEn: f.nameEn, nameAm: f.nameAm, descriptionEn: f.descriptionEn, descriptionAm: f.descriptionAm,
        categoryId: Number(f.categoryId), basePrice: f.basePrice, salePrice: f.salePrice || null,
        stock: Number(f.stock), imageFit: f.imageFit, images: f.images,
      };
      if (f.id) await api.put(`/products/${f.id}`, payload);
      else await api.post('/products', payload);
      notify('✓');
      setF(BLANK_PROD);
      setN((x) => x + 1);
    } catch (er) { notify(explain(er), 'err'); }
  };

  const removeProd = async (id) => {
    if (!window.confirm(t('seller.confirmDelete'))) return;
    try { await api.delete(`/products/${id}`); notify('✓'); setN((x) => x + 1); }
    catch (er) { notify(explain(er), 'err'); }
  };

  const saveVariants = async (e) => {
    e.preventDefault();
    try {
      await api.put(`/products/${stockProd.id}/variants`, {
        variants: stockProd.variants.map((v) => ({ id: v.id, stockQuantity: Number(v.stock_quantity), priceOverride: v.price_override || null })),
      });
      notify('✓');
      setStockProd(null);
      setN((x) => x + 1);
    } catch (er) { notify(explain(er), 'err'); }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="parcel p-5 grid md:grid-cols-2 gap-3.5">
        <div className="md:col-span-2 flex items-center justify-between">
          <h2 className="stencil text-xl text-forest-deep">{f.id ? t('seller.editProduct') : t('seller.newProduct')}</h2>
          {f.id && <button type="button" onClick={() => setF(BLANK_PROD)} className="btn-ghost !min-h-[36px] text-xs">{t('common.cancel')}</button>}
        </div>
        <Field label={t('seller.nameEn')}><input required className="input" value={f.nameEn} onChange={set('nameEn')} /></Field>
        <Field label={t('seller.nameAm')}><input className="input" value={f.nameAm} onChange={set('nameAm')} /></Field>
        <Field label={t('seller.descEn')}><textarea className="input" rows="2" value={f.descriptionEn} onChange={set('descriptionEn')} /></Field>
        <Field label={t('seller.descAm')}><textarea className="input" rows="2" value={f.descriptionAm} onChange={set('descriptionAm')} /></Field>
        <Field label={t('list.category')}>
          <select required className="input" value={f.categoryId} onChange={set('categoryId')}>
            <option value="" />{cats?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-3 gap-2">
          <Field label={t('seller.price')}><input required type="number" min="0" step="0.01" className="input" value={f.basePrice} onChange={set('basePrice')} /></Field>
          <Field label={t('seller.salePrice')}><input type="number" min="0" step="0.01" className="input" value={f.salePrice} onChange={set('salePrice')} /></Field>
          <Field label={t('seller.stock')}><input type="number" min="0" className="input" disabled={Boolean(f.id)} value={f.stock} onChange={set('stock')} /></Field>
        </div>

        <Field label={t('seller.imageFit')}>
          <select className="input" value={f.imageFit} onChange={set('imageFit')}>
            <option value="cover">Cover (Lifestyle / Crafts / Food)</option>
            <option value="contain">Contain (Electronics / Studio)</option>
          </select>
        </Field>

        <div className="space-y-1.5">
          <span className="label">{t('seller.uploadPhotos')}</span>
          <label className="btn-ghost w-full cursor-pointer">
            <Upload size={16} /> {uploading ? t('common.loading') : t('seller.chooseFiles')}
            <input type="file" multiple accept="image/jpeg,image/png,image/webp" className="hidden" onChange={uploadFiles} disabled={uploading} />
          </label>
        </div>

        <div className="md:col-span-2 flex gap-2">
          <input className="input" placeholder={t('seller.imageUrl')} value={urlInput} onChange={(e) => setUrlInput(e.target.value)} />
          <button type="button" onClick={addImageUrl} className="btn-ghost shrink-0"><Plus size={16} /> {t('seller.addUrl')}</button>
        </div>

        {f.images.length > 0 && (
          <div className="md:col-span-2 grid grid-cols-4 sm:grid-cols-6 gap-2.5">
            {f.images.map((u, idx) => (
              <div key={u + idx} className={`relative rounded-lg overflow-hidden border-2 ${idx === 0 ? 'border-forest' : 'border-ink/15'}`}>
                <Img src={u} name={f.nameEn} fit={f.imageFit} className="w-full aspect-square" />
                <button
                  type="button"
                  onClick={() => setF((prev) => ({ ...prev, images: prev.images.filter((_, i) => i !== idx) }))}
                  className="absolute top-1 right-1 bg-ink/80 text-cream rounded-full w-6 h-6 text-xs font-bold"
                >
                  ×
                </button>
                {idx === 0 && <span className="absolute bottom-1 left-1 bg-forest text-cream text-[10px] px-1.5 rounded">Main</span>}
              </div>
            ))}
          </div>
        )}

        <button className="btn-primary md:col-span-2">{t('seller.save')}</button>
      </form>

      {!rows ? <Spinner /> : (
        <Table head={[t('seller.products'), t('seller.price'), t('seller.stock'), t('orders.status'), t('admin.actions')]}>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="p-3 flex items-center gap-2.5">
                <Img src={r.image_url} name={r.name} fit={r.image_fit} className="w-11 h-11 rounded-lg shrink-0" />
                <div>
                  <span className="font-semibold">{r.name}</span>
                  {r.rejection_reason && <p className="text-ember text-xs">{r.rejection_reason}</p>}
                </div>
              </td>
              <td className="p-3 tabular-nums">{etb(r.base_price, lang)}</td>
              <td className="p-3">{r.stock}</td>
              <td className="p-3"><Badge tone={r.status === 'active' ? 'leaf' : r.status === 'rejected' ? 'ember' : 'gold'}>{r.status}</Badge></td>
              <td className="p-3">
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => editRow(r)} className="btn-ghost !min-h-[34px] !px-2.5 text-xs"><Edit2 size={14} /></button>
                  {r.variants?.length > 0 && <button type="button" onClick={() => setStockProd(r)} className="btn-ghost !min-h-[34px] !px-2.5 text-xs" title={t('seller.stock')}><Package size={14} /></button>}
                  <button type="button" onClick={() => removeProd(r.id)} className="btn-ghost !min-h-[34px] !px-2.5 text-xs text-ember"><Trash2 size={14} /></button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}

      {stockProd && (
        <div className="fixed inset-0 z-50 bg-ink/55 flex items-center justify-center p-4" onClick={() => setStockProd(null)}>
          <form onSubmit={saveVariants} onClick={(e) => e.stopPropagation()} className="parcel p-5 w-full max-w-md space-y-4">
            <h3 className="stencil text-xl text-forest-deep">{stockProd.name} — {t('seller.inventory')}</h3>
            {stockProd.variants.map((v, i) => (
              <div key={v.id} className="grid grid-cols-2 gap-2 items-center border-b border-ink/10 pb-2">
                <span className="text-xs font-mono">{v.sku}</span>
                <input
                  type="number"
                  min="0"
                  className="input !min-h-[38px]"
                  value={v.stock_quantity}
                  onChange={(e) => {
                    const next = [...stockProd.variants];
                    next[i] = { ...v, stock_quantity: e.target.value };
                    setStockProd({ ...stockProd, variants: next });
                  }}
                />
              </div>
            ))}
            <div className="flex gap-2 justify-end">
              <button type="button" className="btn-ghost !min-h-[38px]" onClick={() => setStockProd(null)}>{t('common.cancel')}</button>
              <button className="btn-primary !min-h-[38px]">{t('common.save')}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

const NEXT = { pending: ['confirmed', 'cancelled'], confirmed: ['processing', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['out_for_delivery'], out_for_delivery: ['delivered'] };

function SellerOrders({ lang }) {
  const { t } = useTranslation();
  const { notify, explain } = useApp();
  const [n, setN] = useState(0);
  const [detail, setDetail] = useState(null);
  const { data: rows, error } = useFetch('/seller/orders', {}, [n]);

  const move = async (id, status) => {
    try { await api.post(`/seller/orders/${id}/status`, { status }); setN(n + 1); }
    catch (e) { notify(explain(e), 'err'); }
  };

  const view = async (id) => {
    try { setDetail((await api.get(`/seller/orders/${id}`)).data.data); }
    catch (e) { notify(explain(e), 'err'); }
  };

  if (error) return <ErrorState msg={explain(error)} />;
  if (!rows) return <Spinner />;
  return (
    <div className="space-y-4">
      <Table head={['#', t('checkout.fullName'), t('checkout.city'), t('cart.subtotal'), t('orders.status'), t('seller.moveTo')]}>
        {rows.map((r) => (
          <tr key={r.id}>
            <td className="p-3 tabular-nums font-medium">
              <button type="button" onClick={() => view(r.id)} className="text-forest hover:underline inline-flex items-center gap-1"><Eye size={14} /> {r.order_number}</button>
            </td>
            <td className="p-3">{r.customer_name}</td>
            <td className="p-3">{r.city}</td>
            <td className="p-3 tabular-nums">{etb(r.subtotal, lang)}</td>
            <td className="p-3"><Badge tone={statusTone(r.status)}>{t(`orders.statuses.${r.status}`)}</Badge></td>
            <td className="p-3 space-x-1">
              {(NEXT[r.status] || []).map((s) => (
                <button key={s} className="btn-ghost !min-h-[34px] !px-2.5 text-xs" onClick={() => move(r.id, s)}>{t(`orders.statuses.${s}`)}</button>
              ))}
            </td>
          </tr>
        ))}
      </Table>

      {detail && (
        <div className="fixed inset-0 z-50 bg-ink/55 flex items-center justify-center p-4" onClick={() => setDetail(null)}>
          <div className="parcel p-5 max-w-lg w-full space-y-3" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center">
              <h3 className="stencil text-xl">{detail.order_number}</h3>
              <button onClick={() => setDetail(null)} className="btn-ghost !min-h-[34px] !px-2.5">×</button>
            </div>
            <p className="text-sm">{detail.customer_name} · {detail.customer_phone}</p>
            <p className="text-xs text-ink/70">{detail.shipping_address?.addressLine}, {detail.shipping_address?.city}, {detail.shipping_address?.region}</p>
            <ul className="border-t border-ink/10 pt-2 text-sm space-y-1">
              {detail.items?.map((i, idx) => <li key={idx} className="flex justify-between"><span>{i.quantity} × {i.name}</span><span>{etb(i.line_total, lang)}</span></li>)}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function SellerStore() {
  const { t } = useTranslation();
  const { notify, explain } = useApp();
  const { data } = useFetch('/seller/store');
  const [f, setF] = useState(null);
  const cur = f || (data ? { name: data.name || '', descriptionEn: data.description_en || '', descriptionAm: data.description_am || '', region: data.region || '', city: data.city || '' } : null);
  if (!cur) return <Spinner />;

  const save = async (e) => {
    e.preventDefault();
    try { await api.put('/seller/store', cur); notify('✓'); }
    catch (er) { notify(explain(er), 'err'); }
  };

  return (
    <form onSubmit={save} className="parcel p-5 max-w-2xl space-y-3">
      <h2 className="stencil text-xl text-forest-deep">{t('seller.storeProfile')}</h2>
      <Field label={t('seller.business')}><input required className="input" value={cur.name} onChange={(e) => setF({ ...cur, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t('checkout.region')}><input className="input" value={cur.region} onChange={(e) => setF({ ...cur, region: e.target.value })} /></Field>
        <Field label={t('checkout.city')}><input className="input" value={cur.city} onChange={(e) => setF({ ...cur, city: e.target.value })} /></Field>
      </div>
      <Field label={t('seller.descEn')}><textarea className="input" rows="3" value={cur.descriptionEn} onChange={(e) => setF({ ...cur, descriptionEn: e.target.value })} /></Field>
      <Field label={t('seller.descAm')}><textarea className="input" rows="3" value={cur.descriptionAm} onChange={(e) => setF({ ...cur, descriptionAm: e.target.value })} /></Field>
      <button className="btn-primary">{t('common.save')}</button>
    </form>
  );
}
