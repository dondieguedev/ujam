import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { api, registerStepUp } from './api.js';
import { useAuth } from './auth.jsx';

/* ---------- Données asynchrones ---------- */
export function useAsync(fn, deps = []) {
  const [st, setSt] = useState({ data: null, loading: true, error: null });
  const run = useCallback(() => { setSt((s) => ({ ...s, loading: true, error: null })); return fn().then((data) => setSt({ data, loading: false, error: null })).catch((error) => setSt({ data: null, loading: false, error })); }, deps); // eslint-disable-line
  useEffect(() => { run(); }, [run]);
  return { ...st, reload: run, setData: (data) => setSt((s) => ({ ...s, data })) };
}
export function Async({ state, children, empty }) {
  if (state.loading && !state.data) return <Spinner />;
  if (state.error) return <Alert kind="err">{state.error.message}</Alert>;
  if (empty && (!state.data || state.data.length === 0)) return <p className="empty">{empty}</p>;
  return children(state.data);
}

/* ---------- Éléments de base ---------- */
export const Spinner = () => <div className="center" role="status" style={{ padding: 40 }}><span className="btn" aria-busy="true" style={{ background: 'none', border: 0, color: 'var(--title)', pointerEvents: 'none' }}>Chargement…</span></div>;
export const Alert = ({ kind = '', children, ...p }) => <div className={`alert ${kind}`} role={kind === 'err' ? 'alert' : 'status'} {...p}><div>{children}</div></div>;
export const Badge = ({ kind = '', children }) => <span className={`badge ${kind}`}>{children}</span>;
export const Card = ({ children, className = '', ...p }) => <div className={`card ${className}`} {...p}>{children}</div>;
export function Btn({ to, href, kind = '', small, block, busy, children, ...p }) {
  const cls = `btn ${kind} ${small ? 'small' : ''} ${block ? 'block' : ''}`;
  if (to) return <Link className={cls} to={to} {...p}>{children}</Link>;
  if (href) return <a className={cls} href={href} {...p}>{children}</a>;
  return <button type="button" className={cls} aria-busy={busy ? 'true' : undefined} disabled={busy || p.disabled} {...p}>{children}</button>;
}
export function Field({ label, hint, error, children, id }) {
  const fid = id || 'f' + String(label).replace(/\W+/g, '').toLowerCase();
  return <div className="field"><label htmlFor={fid}>{label}</label>{children(fid)}{hint && <div className="hint">{hint}</div>}{error && <div className="err-text">{error}</div>}</div>;
}
export const Input = ({ label, hint, error, ...p }) => <Field label={label} hint={hint} error={error}>{(id) => <input id={id} {...p} />}</Field>;
export const Select = ({ label, hint, options, placeholder, ...p }) => <Field label={label} hint={hint}>{(id) => <select id={id} {...p}>{placeholder !== undefined && <option value="">{placeholder}</option>}{options.map((o) => <option key={o.value ?? o} value={o.value ?? o}>{o.label ?? o}</option>)}</select>}</Field>;
export const Check = ({ label, ...p }) => { const id = 'c' + Math.random().toString(36).slice(2, 7); return <div className="check"><input id={id} type="checkbox" {...p} /><label htmlFor={id}>{label}</label></div>; };
export const Money = ({ amount, currency }) => <>{Number(amount).toLocaleString('fr-FR')} {currency}</>;
export const fmtDate = (d, time) => (d ? new Date(d).toLocaleString('fr-FR', time ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'medium' }) : '-');

const STATUS = {
  active: ['ok', 'Actif'], prospect: ['warn', 'Adhésion en attente'], pending_confirmation: ['warn', 'À confirmer'], suspended: ['err', 'Suspendu'], blocked: ['err', 'Bloqué'], archived: ['', 'Archivé'], deleted: ['', 'Supprimé'],
  pending: ['warn', 'En attente'], proof_submitted: ['info', 'Preuve à vérifier'], paid: ['ok', 'Payé'], failed: ['err', 'Échoué'], expired: ['', 'Expiré'], cancelled: ['', 'Annulé'], refunded: ['', 'Remboursé'],
  draft: ['', 'Brouillon'], review: ['info', 'En relecture'], published: ['ok', 'Publié'], open: ['ok', 'Ouvert'], closed: ['', 'Clos'], decided: ['dark', 'Décidé'],
  submitted: ['info', 'Déposée'], awaiting_payment: ['warn', 'Paiement requis'], under_review: ['info', 'En étude'], accepted: ['ok', 'Retenue'], rejected: ['err', 'Rejetée'], waitlist: ['warn', 'Liste d’attente'], awaiting_confirmation: ['warn', 'Confirmation attendue'], confirmed: ['ok', 'Confirmée'], ineligible: ['err', 'Non recevable'], withdrawn: ['', 'Retirée'], closed_post: ['', 'Poste pourvu'],
  provisional: ['warn', 'Provisoire'], sent: ['ok', 'Envoyé'],
};
export const StatusBadge = ({ s }) => { const [k, l] = STATUS[s] ?? ['', s]; return <Badge kind={k}>{l}</Badge>; };

/* ---------- Tableau → cartes sur mobile ---------- */
export function Table({ cols, rows, onRow, empty = 'Aucun résultat.', rowKey = (r) => r.id }) {
  if (!rows?.length) return <p className="empty">{empty}</p>;
  return <div className="table-wrap" role="region" aria-label="Tableau de données" tabIndex={0}><table className="rtable"><thead><tr>{cols.map((c) => <th key={c.label} scope="col">{c.label}</th>)}</tr></thead>
    <tbody>{rows.map((r) => <tr key={rowKey(r)} className={onRow ? 'click' : ''} onClick={onRow ? () => onRow(r) : undefined} onKeyDown={onRow ? (e) => e.key === 'Enter' && onRow(r) : undefined} tabIndex={onRow ? 0 : undefined}>
      {cols.map((c) => <td key={c.label} data-label={c.label} className={c.actions ? 'actions' : ''}>{c.render ? c.render(r) : r[c.key] ?? '-'}</td>)}</tr>)}</tbody></table></div>;
}
export function Pager({ total, limit, offset, onChange }) {
  if (total <= limit) return null;
  const page = Math.floor(offset / limit) + 1, pages = Math.ceil(total / limit);
  return <nav className="pager" aria-label="Pagination"><Btn small kind="secondary" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>← Précédent</Btn><span>Page {page} / {pages}</span><Btn small kind="secondary" disabled={offset + limit >= total} onClick={() => onChange(offset + limit)}>Suivant →</Btn></nav>;
}
export const Tabs = ({ tabs, value, onChange }) => <div className="tabs" role="tablist">{tabs.map((t) => <button key={t.key} role="tab" aria-selected={value === t.key} className={value === t.key ? 'on' : ''} onClick={() => onChange(t.key)}>{t.label}</button>)}</div>;
export const Stepper = ({ steps, current }) => <ol className="stepper" style={{ listStyle: 'none', padding: 0 }}>{steps.map((s, i) => <li key={s} className={`s ${i === current ? 'on' : i < current ? 'done' : ''}`} aria-current={i === current ? 'step' : undefined}>{i + 1}. {s}</li>)}</ol>;

/* ---------- Fenêtre modale ---------- */
export function Modal({ title, onClose, children }) {
  const ref = useRef();
  useEffect(() => { const prev = document.activeElement; ref.current?.querySelector('input,select,textarea,button')?.focus(); const k = (e) => e.key === 'Escape' && onClose?.(); document.addEventListener('keydown', k); return () => { document.removeEventListener('keydown', k); prev?.focus?.(); }; }, []); // eslint-disable-line
  return <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}><div className="modal" role="dialog" aria-modal="true" aria-label={title} ref={ref}><h3>{title}</h3>{children}</div></div>;
}

/* ---------- Notifications éphémères ---------- */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((message, kind = '') => { const id = Math.random(); setItems((x) => [...x, { id, message, kind }]); setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 5000); }, []);
  return <ToastCtx.Provider value={push}>{children}<div className="toast-host" aria-live="polite">{items.map((i) => <div key={i.id} className={`toast ${i.kind}`}>{i.message}</div>)}</div></ToastCtx.Provider>;
}

/* ---------- Vérification renforcée (actions sensibles) ---------- */
export function StepUpHost() {
  const [req, setReq] = useState(null);
  const { user } = useAuth();
  useEffect(() => { registerStepUp(() => new Promise((resolve, reject) => setReq({ resolve, reject }))); }, []);
  const [sent, setSent] = useState(false), [code, setCode] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const close = (ok) => { if (ok) req.resolve(); else req.reject(new Error('Vérification annulée')); setReq(null); setSent(false); setCode(''); setErr(''); };
  const send = async (channel) => { setBusy(true); setErr(''); try { await api.post('/auth/stepup/request', { channel }); setSent(true); } catch (e) { setErr(e.message); } setBusy(false); };
  const verify = async () => { setBusy(true); setErr(''); try { await api.post('/auth/stepup/verify', { code }); close(true); } catch (e) { setErr(e.message); } setBusy(false); };
  if (!req) return null;
  return <Modal title="Vérification renforcée" onClose={() => close(false)}>
    <p>Cette action est sensible. Confirmez que c’est bien vous : un code à usage unique va vous être envoyé.</p>
    {err && <Alert kind="err">{err}</Alert>}
    {!sent ? <div className="stack"><Btn block busy={busy} onClick={() => send('email')}>Recevoir le code par e-mail</Btn>{user?.phone && <Btn block kind="secondary" busy={busy} onClick={() => send('whatsapp')}>Recevoir le code par WhatsApp</Btn>}</div>
      : <><Input label="Code reçu" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={8} /><div className="row"><Btn kind="secondary" onClick={() => close(false)}>Annuler</Btn><Btn busy={busy} onClick={verify} disabled={code.length < 4}>Confirmer</Btn></div></>}
  </Modal>;
}

/* ---------- Apparition au défilement ---------- */
export function Reveal({ children, as: T = 'div', className = '', ...p }) {
  const ref = useRef();
  useEffect(() => { const el = ref.current; if (!el || !('IntersectionObserver' in window)) { el?.classList.add('in'); return; } const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { el.classList.add('in'); io.disconnect(); } }, { threshold: .08 }); io.observe(el); return () => io.disconnect(); }, []);
  return <T ref={ref} className={`reveal ${className}`} {...p}>{children}</T>;
}

/* ---------- Diagrammes simples ---------- */
export function Bars({ rows, labelKey, valueKey }) {
  const max = Math.max(1, ...rows.map((r) => r[valueKey]));
  return <div className="bars">{rows.map((r) => <div className="bar-row" key={r[labelKey]}><span>{r[labelKey]}</span><div className="track"><div className="fill" style={{ width: `${(r[valueKey] / max) * 100}%` }} /></div><b>{r[valueKey]}</b></div>)}</div>;
}
export function Columns({ rows, labelKey, valueKey }) {
  const max = Math.max(1, ...rows.map((r) => r[valueKey]));
  return <><div className="cols" role="img" aria-label="Évolution mensuelle">{rows.map((r) => <div key={r[labelKey]} className="col" title={`${r[labelKey]} : ${r[valueKey]}`} style={{ height: `${(r[valueKey] / max) * 100}%` }} />)}</div><div className="cols-lab">{rows.map((r) => <span key={r[labelKey]}>{String(r[labelKey]).slice(5)}</span>)}</div></>;
}
export { Link, NavLink };
