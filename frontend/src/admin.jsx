import { useEffect, useState } from 'react';
import { api, qs } from './api.js';
import { Alert, Btn, Field, Input, Modal, Table, StatusBadge } from './ui.jsx';

/** Fenêtre de confirmation avec motif (actions sensibles). */
export function ReasonModal({ title, children, label = 'Motif', confirmWord, onSubmit, onClose, danger, submit = 'Confirmer' }) {
  const [reason, setReason] = useState(''), [word, setWord] = useState(''), [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const go = async () => { setBusy(true); setErr(''); try { await onSubmit(reason, word); onClose(); } catch (e) { setErr(e.message); setBusy(false); } };
  return <Modal title={title} onClose={onClose}>{children}{err && <Alert kind="err">{err}</Alert>}
    <Field label={label}>{(id) => <textarea id={id} value={reason} onChange={(e) => setReason(e.target.value)} style={{ minHeight: 96 }} />}</Field>
    {confirmWord && <Input label={`Pour confirmer, saisissez : ${confirmWord}`} value={word} onChange={(e) => setWord(e.target.value)} />}
    <div className="row"><Btn kind={danger ? 'danger' : ''} busy={busy} disabled={reason.trim().length < 3 || (confirmWord && word !== confirmWord)} onClick={go}>{submit}</Btn><Btn kind="secondary" onClick={onClose}>Annuler</Btn></div></Modal>;
}

/** Recherche et choix d'un membre (dans le périmètre de l'administrateur). */
export function MemberPicker({ onPick, status = 'active', placeholder = 'Nom, e-mail, téléphone ou n° UJAM', countryId, territoryId }) {
  const [q, setQ] = useState(''), [rows, setRows] = useState([]), [err, setErr] = useState('');
  useEffect(() => { if (q.trim().length < 2) { setRows([]); return; } const t = setTimeout(() => api.get('/admin/users' + qs({ q, status, countryId, territoryId, limit: 8 })).then((r) => { setRows(r.rows); setErr(''); }).catch((e) => setErr(e.message)), 300); return () => clearTimeout(t); }, [q, status, countryId, territoryId]);
  return <div><Input label="Rechercher un membre" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} />{err && <Alert kind="err">{err}</Alert>}
    {rows.length > 0 && <Table rows={rows} cols={[{ label: 'Membre', render: (r) => <><b>{r.first_name} {r.last_name}</b><br /><span className="soft small">{r.member_number}</span></> }, { label: 'Lieu', render: (r) => `${r.territory}, ${r.country}` }, { label: '', actions: true, render: (r) => <Btn small onClick={() => { onPick(r); setQ(''); setRows([]); }}>Choisir</Btn> }]} />}</div>;
}

/** Éditeur de texte enrichi minimal (contenu nettoyé côté serveur). */
export function RichText({ value, onChange, onImage }) {
  const [ref, setRef] = useState(null);
  useEffect(() => { if (ref && ref.innerHTML !== value) ref.innerHTML = value ?? ''; }, [ref]); // eslint-disable-line
  const cmd = (c, v) => { document.execCommand(c, false, v); onChange(ref.innerHTML); };
  const B = ({ c, v, children, label }) => <button type="button" className="btn secondary small" style={{ minHeight: 44, padding: '0 14px' }} aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={() => cmd(c, v)}>{children}</button>;
  return <div><div className="row" style={{ gap: 8, marginBottom: 8 }}><B c="bold" label="Gras"><b>G</b></B><B c="italic" label="Italique"><i>I</i></B><B c="formatBlock" v="h2" label="Titre">Titre</B><B c="formatBlock" v="h3" label="Sous-titre">Sous-titre</B><B c="formatBlock" v="p" label="Paragraphe">¶</B><B c="insertUnorderedList" label="Liste">• Liste</B><B c="formatBlock" v="blockquote" label="Citation">“ ”</B>
    <button type="button" className="btn secondary small" style={{ minHeight: 44 }} onMouseDown={(e) => e.preventDefault()} onClick={() => { const u = prompt('Adresse du lien (https://…)'); if (u) cmd('createLink', u); }}>Lien</button>
    {onImage && <label className="btn secondary small" style={{ minHeight: 44, cursor: 'pointer' }}>Image<input type="file" accept=".jpg,.jpeg,.png,.webp" hidden onChange={async (e) => { const f = e.target.files[0]; if (!f) return; const url = await onImage(f); if (url) cmd('insertImage', url); }} /></label>}</div>
    <div ref={setRef} contentEditable role="textbox" aria-multiline="true" aria-label="Contenu" suppressContentEditableWarning className="prose" onInput={(e) => onChange(e.currentTarget.innerHTML)} style={{ minHeight: 260, border: '2px solid var(--link)', borderRadius: 12, padding: 16, background: 'var(--input-bg)', maxWidth: 'none' }} /></div>;
}
export const uploadImage = async (file) => { const fd = new FormData(); fd.append('file', file); const r = await api.upload('/admin/uploads/image', fd); return r.url; };
export const COUNTRY_LABEL = (c) => c.name;
