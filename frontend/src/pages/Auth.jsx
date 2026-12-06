import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api, { errorCode, errorDetails } from '../services/api';
import { useApp } from '../context/AppContext';
import { Field } from '../components/ui';

export function Login() {
  const { t } = useTranslation(); const { setUser, explain } = useApp(); const nav = useNavigate();
  const [f, setF] = useState({ identifier: '', password: '' }); const [err, setErr] = useState('');
  const go = async (e) => { e.preventDefault(); setErr(''); try { const r = await api.post('/auth/login', f); setUser(r.data.data); nav(r.data.data.role === 'admin' ? '/admin' : r.data.data.role === 'seller' ? '/seller' : '/'); } catch (er) { setErr(explain(er)); } };
  return <form onSubmit={go} className="max-w-sm mx-auto parcel p-6 space-y-4"><h1 className="stencil text-2xl">{t('auth.login')}</h1>
    <Field label={t('auth.email')}><input className="input" autoComplete="username" required value={f.identifier} onChange={(e) => setF({ ...f, identifier: e.target.value })} /></Field>
    <Field label={t('auth.password')}><input className="input" type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
    {err && <p role="alert" className="text-ember font-semibold">{err}</p>}
    <button className="btn-primary w-full">{t('auth.login')}</button>
    <p className="text-sm">{t('auth.noAccount')} <Link className="underline font-semibold" to="/register">{t('auth.register')}</Link></p></form>;
}
export function Register() {
  const { t, i18n } = useTranslation(); const { setUser, explain } = useApp(); const nav = useNavigate();
  const [f, setF] = useState({ fullName: '', email: '', phone: '', password: '' }); const [err, setErr] = useState(''); const [fields, setFields] = useState([]);
  const go = async (e) => { e.preventDefault(); setErr(''); setFields([]);
    try { const r = await api.post('/auth/register', { ...f, email: f.email || undefined, phone: f.phone || undefined, locale: i18n.language }); setUser(r.data.data); nav('/'); }
    catch (er) { setErr(explain(er)); setFields((errorDetails(er) || []).map((d) => d.field)); if ((errorDetails(er) || []).some((d) => d.code === 'WEAK_PASSWORD')) setErr(t('errors.WEAK_PASSWORD')); } };
  const bad = (k) => fields.includes(k) ? '!border-ember' : '';
  return <form onSubmit={go} className="max-w-sm mx-auto parcel p-6 space-y-4"><h1 className="stencil text-2xl">{t('auth.register')}</h1>
    <Field label={t('auth.fullName')}><input className={`input ${bad('fullName')}`} required value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} /></Field>
    <Field label={t('auth.emailOnly')}><input className={`input ${bad('email')}`} type="email" autoComplete="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
    <Field label={t('auth.phone')}><input className={`input ${bad('phone')}`} inputMode="tel" placeholder="09XXXXXXXX" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
    <Field label={t('auth.password')}><input className={`input ${bad('password')}`} type="password" minLength={8} autoComplete="new-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
    {err && <p role="alert" className="text-ember font-semibold">{err}</p>}
    <button className="btn-primary w-full">{t('auth.register')}</button>
    <p className="text-sm">{t('auth.haveAccount')} <Link className="underline font-semibold" to="/login">{t('auth.login')}</Link></p></form>;
}
