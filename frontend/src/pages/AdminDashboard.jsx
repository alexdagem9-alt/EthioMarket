import { useState } from 'react';
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Eye, Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import api from '../services/api';
import { useApp } from '../context/AppContext';
import { Spinner, ErrorState, Field, Badge, statusTone, useFetch, Stars } from '../components/ui';
import { etb, date } from '../utils/format';
import { Stat, Tabs, Table } from './SellerDashboard';

export function Admin({ tab }) {
  const { t } = useTranslation();
  return (
    <div>
      <h1 className="stencil text-3xl text-forest-deep mb-3">{t('nav.admin')}</h1>
      <Tabs items={[
        ['/admin', t('admin.overview')],
        ['/admin/users', t('admin.users')],
        ['/admin/sellers', t('admin.sellers')],
        ['/admin/products', t('admin.products')],
        ['/admin/categories', t('admin.categories')],
        ['/admin/orders', t('admin.orders')],
        ['/admin/reviews', t('admin.reviews')],
        ['/admin/operations', t('admin.operations')],
        ['/admin/settings', t('admin.settings')],
      ]} />
      {tab === 'overview' && <AdminOverview />}
      {tab === 'users' && <AdminUsers />}
      {tab === 'sellers' && <AdminSellers />}
      {tab === 'products' && <AdminProducts />}
      {tab === 'categories' && <AdminCategories />}
      {tab === 'orders' && <AdminOrders />}
      {tab === 'reviews' && <AdminReviews />}
      {tab === 'operations' && <AdminOperations />}
      {tab === 'settings' && <AdminSettings />}
    </div>
  );
}

function AdminOverview() {
  const { t, i18n } = useTranslation();
  const { explain } = useApp();
  const { data: d, error } = useFetch('/admin/dashboard');
  const { data: rev } = useFetch('/admin/reports/revenue');
  const { data: logs } = useFetch('/admin/audit-logs');
  if (error) return <ErrorState msg={explain(error)} />;
  if (!d) return <Spinner />;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        <Stat label={t('seller.revenue')} value={etb(d.revenue, i18n.language)} />
        <Stat label={t('seller.orders')} value={d.orders} />
        <Stat label={t('admin.customers')} value={d.customers} />
        <Stat label={t('admin.sellers')} value={d.sellers} />
        <Stat label={t('admin.pendingSellers')} value={d.pendingSellers} />
        <Stat label={t('admin.pendingProducts')} value={d.pendingProducts} />
      </div>

      {rev?.length > 0 && (
        <div className="parcel p-4">
          <h2 className="font-semibold mb-2">{t('admin.salesAnalytics')}</h2>
          <div className="h-56">
            <ResponsiveContainer>
              <BarChart data={rev.map((r) => ({ ...r, revenue: Number(r.revenue) }))}>
                <XAxis dataKey="day" fontSize={11} /><YAxis fontSize={11} /><Tooltip />
                <Bar dataKey="revenue" fill="#1F4D3A" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <Table head={['#', t('orders.status'), t('checkout.total'), t('orders.placed')]}>
        {d.recentOrders.map((o) => (
          <tr key={o.id}>
            <td className="p-3 font-medium">{o.order_number}</td>
            <td className="p-3"><Badge tone={statusTone(o.status)}>{t(`orders.statuses.${o.status}`)}</Badge></td>
            <td className="p-3 tabular-nums">{etb(o.grand_total, i18n.language)}</td>
            <td className="p-3 text-xs text-ink/65">{date(o.created_at, i18n.language)}</td>
          </tr>
        ))}
      </Table>

      {logs?.length > 0 && (
        <div className="parcel p-4 space-y-2">
          <h2 className="font-semibold">{t('admin.auditLogs')}</h2>
          <ul className="divide-y divide-ink/10 text-xs max-h-60 overflow-y-auto">
            {logs.slice(0, 15).map((l) => (
              <li key={l.id} className="py-1.5 flex justify-between gap-2">
                <span><b>{l.action}</b> · {l.entity_type} #{l.entity_id}</span>
                <span className="text-ink/60">{date(l.created_at, i18n.language)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function AdminUsers() {
  const { t } = useTranslation();
  const { notify, explain } = useApp();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [n, setN] = useState(0);
  const { data } = useFetch('/admin/users', { q: q || undefined, role: role || undefined }, [q, role, n]);

  const toggle = async (u) => {
    try {
      if (u.status === 'active') {
        const reason = window.prompt(t('admin.reason'));
        if (!reason) return;
        await api.post(`/admin/users/${u.id}/suspend`, { reason });
      } else {
        await api.post(`/admin/users/${u.id}/reactivate`, {});
      }
      setN((x) => x + 1);
    } catch (e) { notify(explain(e), 'err'); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder={t('nav.search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input !w-auto" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">{t('list.all')}</option>
          <option value="customer">Customer</option><option value="seller">Seller</option><option value="admin">Admin</option>
        </select>
      </div>
      {!data ? <Spinner /> : (
        <Table head={[t('auth.fullName'), t('auth.email'), 'Role', t('orders.status'), t('admin.actions')]}>
          {data.map((u) => (
            <tr key={u.id}>
              <td className="p-3 font-medium">{u.full_name}</td>
              <td className="p-3 text-xs">{u.email || u.phone}</td>
              <td className="p-3"><Badge>{u.role}</Badge></td>
              <td className="p-3"><Badge tone={statusTone(u.status)}>{u.status}</Badge></td>
              <td className="p-3">
                {u.role !== 'admin' && (
                  <button className="btn-ghost !min-h-[34px] !px-2.5 text-xs" onClick={() => toggle(u)}>
                    {u.status === 'active' ? t('admin.suspend') : t('admin.reactivate')}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

function ModerationList({ rows, kind, reload }) {
  const { t } = useTranslation();
  const { notify, explain } = useApp();
  const act = async (id, verb) => {
    let body = {};
    if (verb === 'reject') {
      const reason = window.prompt(t('admin.reason'));
      if (!reason) return;
      body = { reason };
    }
    try { await api.post(`/admin/${kind}/${id}/${verb}`, body); reload(); }
    catch (e) { notify(explain(e), 'err'); }
  };
  if (!rows.length) return <p className="parcel p-6 text-ink/70">{t('admin.none')}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.id} className="parcel p-4 flex flex-wrap justify-between gap-2 items-center">
          <div>
            <b>{r.business_name || r.name}</b> <Badge tone={statusTone(r.status)}>{r.status}</Badge>
            <p className="text-xs text-ink/70 mt-0.5">{r.full_name || r.store} · {r.email || r.slug || ''} · {r.city || ''}</p>
          </div>
          <div className="flex gap-2">
            {r.status !== 'approved' && r.status !== 'active' && (
              <button className="btn-primary !min-h-[38px]" onClick={() => act(r.id, 'approve')}>{t('admin.approve')}</button>
            )}
            {r.status !== 'rejected' && (
              <button className="btn-ghost !min-h-[38px] text-ember" onClick={() => act(r.id, 'reject')}>{t('admin.reject')}</button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

function AdminSellers() {
  const [status, setStatus] = useState('pending');
  const [n, setN] = useState(0);
  const { data } = useFetch('/admin/sellers', { status: status || undefined }, [status, n]);
  return (
    <div className="space-y-4">
      <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="pending">Pending</option><option value="approved">Approved</option><option value="rejected">Rejected</option><option value="">All</option>
      </select>
      {data ? <ModerationList rows={data} kind="sellers" reload={() => setN(n + 1)} /> : <Spinner />}
    </div>
  );
}

function AdminProducts() {
  const [status, setStatus] = useState('pending_review');
  const [n, setN] = useState(0);
  const { data } = useFetch('/admin/products', { status: status || undefined }, [status, n]);
  return (
    <div className="space-y-4">
      <select className="input !w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
        <option value="pending_review">Pending Review</option><option value="active">Active</option><option value="rejected">Rejected</option><option value="">All</option>
      </select>
      {data ? <ModerationList rows={data} kind="products" reload={() => setN(n + 1)} /> : <Spinner />}
    </div>
  );
}

function AdminCategories() {
  const { t } = useTranslation();
  const { notify, explain } = useApp();
  const [n, setN] = useState(0);
  const { data } = useFetch('/admin/categories', {}, [n]);
  const [f, setF] = useState({ nameEn: '', nameAm: '', imageUrl: '', sortOrder: 0 });

  const create = async (e) => {
    e.preventDefault();
    try { await api.post('/admin/categories', { ...f, sortOrder: Number(f.sortOrder) }); setF({ nameEn: '', nameAm: '', imageUrl: '', sortOrder: 0 }); setN(n + 1); }
    catch (er) { notify(explain(er), 'err'); }
  };
  const del = async (id) => {
    try { await api.delete(`/admin/categories/${id}`); setN(n + 1); }
    catch (er) { notify(explain(er), 'err'); }
  };

  return (
    <div className="space-y-5">
      <form onSubmit={create} className="parcel p-4 grid sm:grid-cols-4 gap-3 items-end">
        <Field label={t('seller.nameEn')}><input required className="input" value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} /></Field>
        <Field label={t('seller.nameAm')}><input className="input" value={f.nameAm} onChange={(e) => setF({ ...f, nameAm: e.target.value })} /></Field>
        <Field label={t('seller.imageUrl')}><input className="input" value={f.imageUrl} onChange={(e) => setF({ ...f, imageUrl: e.target.value })} /></Field>
        <button className="btn-primary">{t('admin.addCategory')}</button>
      </form>
      {!data ? <Spinner /> : (
        <Table head={['Slug', t('seller.nameEn'), t('seller.nameAm'), t('admin.actions')]}>
          {data.map((c) => (
            <tr key={c.id}>
              <td className="p-3 font-mono text-xs">{c.slug}</td>
              <td className="p-3 font-medium">{c.name_en}</td>
              <td className="p-3">{c.name_am}</td>
              <td className="p-3"><button onClick={() => del(c.id)} className="btn-ghost !min-h-[34px] !px-2 text-ember"><Trash2 size={14} /></button></td>
            </tr>
          ))}
        </Table>
      )}
    </div>
  );
}

const NEXT_STATUSES = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['out_for_delivery'],
  out_for_delivery: ['delivered'],
};

function AdminOrders() {
  const { t, i18n } = useTranslation();
  const { notify, explain } = useApp();
  const [n, setN] = useState(0);
  const [detail, setDetail] = useState(null);
  const { data } = useFetch('/admin/orders', {}, [n]);

  const inspect = async (id) => {
    try { setDetail((await api.get(`/admin/orders/${id}`)).data.data); }
    catch (e) { notify(explain(e), 'err'); }
  };

  const movePkg = async (soId, status) => {
    try {
      await api.post(`/admin/seller-orders/${soId}/status`, { status });
      await inspect(detail.id);
      setN((x) => x + 1);
    } catch (e) { notify(explain(e), 'err'); }
  };

  if (!data) return <Spinner />;
  return (
    <div className="space-y-4">
      <Table head={['#', t('checkout.fullName'), t('orders.status'), t('orders.payment'), t('checkout.total')]}>
        {data.map((o) => (
          <tr key={o.id}>
            <td className="p-3"><button onClick={() => inspect(o.id)} className="text-forest font-semibold hover:underline inline-flex items-center gap-1"><Eye size={14} /> {o.order_number}</button></td>
            <td className="p-3">{o.customer_name}</td>
            <td className="p-3"><Badge tone={statusTone(o.status)}>{t(`orders.statuses.${o.status}`)}</Badge></td>
            <td className="p-3 text-xs">{o.payment_method} · {o.payment_status}</td>
            <td className="p-3 tabular-nums">{etb(o.grand_total, i18n.language)}</td>
          </tr>
        ))}
      </Table>

      {detail && (
        <div className="fixed inset-0 z-50 bg-ink/55 flex items-center justify-center p-4" onClick={() => setDetail(null)}>
          <div className="parcel p-5 max-w-xl w-full space-y-3 max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center"><h3 className="stencil text-xl">{detail.orderNumber}</h3><button onClick={() => setDetail(null)} className="btn-ghost !min-h-[34px]">×</button></div>
            {detail.packages.map((p) => (
              <div key={p.id} className="border border-ink/15 rounded-lg p-3 space-y-2">
                <div className="flex justify-between items-center"><b>{p.store_name}</b><Badge tone={statusTone(p.status)}>{p.status}</Badge></div>
                <div className="flex flex-wrap gap-1">
                  {(NEXT_STATUSES[p.status] || []).map((st) => (
                    <button key={st} onClick={() => movePkg(p.id, st)} className="btn-ghost !min-h-[30px] !px-2 text-xs">{t(`orders.statuses.${st}`)}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AdminReviews() {
  const { t } = useTranslation();
  const { notify, explain } = useApp();
  const [n, setN] = useState(0);
  const { data } = useFetch('/admin/reviews', {}, [n]);

  const toggle = async (r) => {
    try { await api.put(`/admin/reviews/${r.id}`, { status: r.status === 'visible' ? 'hidden' : 'visible' }); setN(n + 1); }
    catch (e) { notify(explain(e), 'err'); }
  };

  if (!data) return <Spinner />;
  return (
    <ul className="space-y-2.5">
      {data.map((r) => (
        <li key={r.id} className="parcel p-4 flex flex-wrap justify-between gap-2 items-center">
          <div className="space-y-1">
            <div className="flex items-center gap-2"><Stars value={r.rating} /> <b>{r.product_name}</b> <Badge tone={statusTone(r.status)}>{r.status}</Badge></div>
            <p className="text-sm">{r.title} — {r.body}</p>
            <p className="text-xs text-ink/60">{r.author}</p>
          </div>
          <button onClick={() => toggle(r)} className="btn-ghost !min-h-[36px] text-xs">{r.status === 'visible' ? t('admin.hide') : t('admin.show')}</button>
        </li>
      ))}
    </ul>
  );
}

function AdminOperations() {
  const { t, i18n } = useTranslation();
  const { notify, explain } = useApp();
  const [n, setN] = useState(0);
  const { data: zones } = useFetch('/admin/delivery-zones', {}, [n]);
  const { data: coupons } = useFetch('/admin/coupons', {}, [n]);
  const { data: banners } = useFetch('/admin/banners', {}, [n]);
  const [cp, setCp] = useState({ code: '', type: 'percent', value: 10, minOrderTotal: 0 });

  const createCoupon = async (e) => {
    e.preventDefault();
    try { await api.post('/admin/coupons', { ...cp, value: Number(cp.value), minOrderTotal: Number(cp.minOrderTotal) }); setCp({ code: '', type: 'percent', value: 10, minOrderTotal: 0 }); setN(n + 1); }
    catch (er) { notify(explain(er), 'err'); }
  };
  const toggleCoupon = async (c) => {
    try { await api.put(`/admin/coupons/${c.id}`, { isActive: !c.is_active }); setN(n + 1); }
    catch (er) { notify(explain(er), 'err'); }
  };

  return (
    <div className="space-y-6">
      {zones && (
        <section className="space-y-2">
          <h2 className="stencil text-xl text-forest-deep">{t('admin.zones')}</h2>
          <Table head={[t('checkout.region'), t('checkout.delivery'), t('checkout.free'), 'ETA (days)', t('orders.status')]}>
            {zones.map((z) => (
              <tr key={z.id}><td className="p-3 font-medium">{z.region}{z.city ? ` (${z.city})` : ''}</td><td className="p-3 tabular-nums">{etb(z.fee, i18n.language)}</td><td className="p-3 tabular-nums">{z.free_delivery_threshold ? etb(z.free_delivery_threshold, i18n.language) : '—'}</td><td className="p-3">{z.eta_min_days}–{z.eta_max_days}</td><td className="p-3"><Badge tone={z.is_available ? 'leaf' : 'ember'}>{z.is_available ? 'active' : 'unavailable'}</Badge></td></tr>
            ))}
          </Table>
        </section>
      )}

      {coupons && (
        <section className="space-y-3">
          <h2 className="stencil text-xl text-forest-deep">{t('admin.coupons')}</h2>
          <form onSubmit={createCoupon} className="parcel p-4 grid sm:grid-cols-4 gap-2 items-end">
            <Field label={t('checkout.coupon')}><input required className="input" value={cp.code} onChange={(e) => setCp({ ...cp, code: e.target.value })} /></Field>
            <Field label="Type"><select className="input" value={cp.type} onChange={(e) => setCp({ ...cp, type: e.target.value })}><option value="percent">Percent</option><option value="fixed">Fixed ETB</option><option value="free_delivery">Free Delivery</option></select></Field>
            <Field label="Value"><input type="number" className="input" value={cp.value} onChange={(e) => setCp({ ...cp, value: e.target.value })} /></Field>
            <button className="btn-primary">{t('admin.addCoupon')}</button>
          </form>
          <Table head={['Code', 'Type', 'Value', t('orders.status'), t('admin.actions')]}>
            {coupons.map((c) => (
              <tr key={c.id}>
                <td className="p-3 font-mono font-bold">{c.code}</td><td className="p-3">{c.type}</td><td className="p-3">{c.value}</td>
                <td className="p-3"><Badge tone={c.is_active ? 'leaf' : 'ember'}>{c.is_active ? 'active' : 'inactive'}</Badge></td>
                <td className="p-3"><button onClick={() => toggleCoupon(c)} className="btn-ghost !min-h-[32px] text-xs">Toggle</button></td>
              </tr>
            ))}
          </Table>
        </section>
      )}

      {banners && (
        <section className="space-y-2">
          <h2 className="stencil text-xl text-forest-deep">{t('admin.banners')}</h2>
          <ul className="space-y-2">{banners.map((b) => <li key={b.id} className="parcel p-3 text-sm flex justify-between"><span><b>[{b.placement}]</b> {b.title_en}</span><span className="text-xs text-ink/65">{b.link_url}</span></li>)}</ul>
        </section>
      )}
    </div>
  );
}

function AdminSettings() {
  const { t } = useTranslation();
  const { notify, explain } = useApp();
  const { data } = useFetch('/admin/settings');
  const [f, setF] = useState(null);
  const cur = f || data;
  if (!cur) return <Spinner />;
  const save = async () => { try { await api.put('/admin/settings', cur); notify('✓'); } catch (e) { notify(explain(e), 'err'); } };
  return (
    <div className="parcel p-5 max-w-lg space-y-4">
      <label className="flex gap-2.5 items-center min-h-[44px] cursor-pointer">
        <input type="checkbox" className="w-5 h-5 accent-forest" checked={!!cur.product_moderation_enabled} onChange={(e) => setF({ ...cur, product_moderation_enabled: e.target.checked })} />
        {t('admin.moderation')}
      </label>
      <Field label={t('admin.announcement')}><input className="input" value={cur.site_announcement || ''} onChange={(e) => setF({ ...cur, site_announcement: e.target.value })} /></Field>
      <button className="btn-primary" onClick={save}>{t('common.save')}</button>
    </div>
  );
}
