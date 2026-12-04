import { useLang } from '../../i18n/useLang.js';
import { useState, useEffect } from 'react';
import { api, fileUrl, qs } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Btn, Card, Check, Input, Modal, Select, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { RichText, uploadImage } from '../../admin.jsx';

const CATS = [['actualite', 'Actualité'], ['communique', 'Communiqué'], ['compte_rendu', 'Compte rendu'], ['discours', 'Discours et interviews'], ['point_presse', 'Point de presse']];
export default function Articles() {
  const { l } = useLang();
  const { can } = useAuth(); const toast = useToast();
  const [status, setStatus] = useState(''), [edit, setEdit] = useState(null);
  const st = useAsync(() => api.get('/admin/articles' + qs({ status })), [status]);
  const countries = useAsync(() => api.get('/admin/countries'), []);
  const open = async (id) => setEdit(id ? await api.get(`/admin/articles/${id}`) : { title: '', category: 'actualite', excerpt: '', body: '', image_url: '', country_id: '' });
  const setSt = async (id, status) => { try { await api.post(`/admin/articles/${id}/status`, { status }); toast('Statut mis à jour'); st.reload(); } catch (e) { toast(e.message, 'err'); } };
  return <><div className="row between"><h1>{l('Articles', 'Articles')}</h1><Btn kind="strong" onClick={() => open(null)}>Nouvel article</Btn></div>
    <div style={{ maxWidth: 320 }}><Select label="Statut" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Tous" options={[['draft', 'Brouillons'], ['review', 'En relecture'], ['published', 'Publiés'], ['archived', 'Archivés']].map(([value, label]) => ({ value, label }))} /></div>
    <Async state={st} empty="Aucun article.">{(d) => <Table rows={d} cols={[{ label: 'Titre', render: (a) => <b>{a.title}</b> }, { label: 'Rubrique', render: (a) => CATS.find((c) => c[0] === a.category)?.[1] }, { label: 'Statut', render: (a) => <StatusBadge s={a.status} /> }, { label: 'Auteur', key: 'author' }, { label: 'Mis à jour', render: (a) => fmtDate(a.updated_at) },
      { label: '', actions: true, render: (a) => <div className="row"><Btn small kind="secondary" onClick={() => open(a.id)}>Modifier</Btn>{a.status === 'draft' && <Btn small kind="secondary" onClick={() => setSt(a.id, 'review')}>Soumettre</Btn>}{['draft', 'review'].includes(a.status) && can('content.publish') && <Btn small onClick={() => setSt(a.id, 'published')}>Publier</Btn>}{a.status === 'published' && can('content.publish') && <Btn small kind="secondary" onClick={() => setSt(a.id, 'archived')}>Archiver</Btn>}</div> }]} />}</Async>
    {edit && <Editor a={edit} countries={countries.data ?? []} onClose={() => { setEdit(null); st.reload(); }} />}</>;
}

function Editor({ a, countries, onClose }) {
  const toast = useToast(); const { can } = useAuth();
  const [f, setF] = useState({ ...a, country_id: a.country_id ?? '' }), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [attBusy, setAttBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  // Charger les pièces jointes si l'article existe déjà
  useEffect(() => {
    if (a.id) api.get(`/admin/articles/${a.id}/attachments`).then(setAttachments).catch(() => {});
  }, [a.id]);

  const save = async (publish) => {
    setBusy(true); setErr('');
    try {
      let id = a.id;
      if (id) await api.patch(`/admin/articles/${id}`, { title: f.title, category: f.category, excerpt: f.excerpt || undefined, body: f.body, imageUrl: f.image_url || null });
      else id = (await api.post('/admin/articles', { title: f.title, category: f.category, excerpt: f.excerpt || undefined, body: f.body, imageUrl: f.image_url || null, countryId: f.country_id || null })).id;
      if (publish) await api.post(`/admin/articles/${id}/status`, { status: 'published' });
      toast(publish ? 'Article publié' : 'Article enregistré'); onClose();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const uploadAtt = async (e) => {
    const file = e.target.files[0]; if (!file || !a.id) return;
    setAttBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('label', file.name.replace(/\.[^.]+$/, ''));
      const row = await api.upload(`/admin/articles/${a.id}/attachments`, fd);
      setAttachments((prev) => [...prev, row]);
      toast('Fichier ajouté');
    } catch (x) { setErr(x.message); }
    setAttBusy(false);
    e.target.value = '';
  };

  const removeAtt = async (attId) => {
    if (!confirm('Supprimer cette pièce jointe ?')) return;
    try {
      await api.del(`/admin/articles/${a.id}/attachments/${attId}`);
      setAttachments((prev) => prev.filter((x) => x.id !== attId));
      toast('Pièce jointe supprimée');
    } catch (x) { toast(x.message, 'err'); }
  };

  const fmtSize = (bytes) => bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} Ko` : `${(bytes / 1024 / 1024).toFixed(1)} Mo`;

  return <Modal title={a.id ? "Modifier l'article" : 'Nouvel article'} onClose={onClose}><div style={{ width: '100%' }}>{err && <Alert kind="err">{err}</Alert>}
    <Input label="Titre" value={f.title} onChange={set('title')} /><Select label="Rubrique" value={f.category} onChange={set('category')} options={CATS.map(([value, label]) => ({ value, label }))} />
    {!a.id && <Select label="Portée" value={f.country_id} onChange={set('country_id')} placeholder="International (toute l'UJAM)" options={countries.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }))} />}
    <Input label="Résumé (affiché dans les cartes)" value={f.excerpt ?? ''} onChange={set('excerpt')} maxLength={400} />
    <div className="field"><label htmlFor="img">Image de couverture</label>{f.image_url && <img src={fileUrl(f.image_url)} alt="" style={{ maxHeight: 120, display: 'block', marginBottom: 8 }} />}<input id="img" type="file" accept=".jpg,.jpeg,.png,.webp" onChange={async (e) => { const file = e.target.files[0]; if (file) { try { setF({ ...f, image_url: await uploadImage(file) }); } catch (x) { setErr(x.message); } } }} /></div>
    <div className="label">Contenu</div><RichText value={f.body} onChange={(body) => setF({ ...f, body })} onImage={async (file) => { try { return await uploadImage(file); } catch (x) { setErr(x.message); } }} />

    {/* ── Pièces jointes PDF ── */}
    {a.id && <div className="field" style={{ marginTop: 24 }}>
      <label>Pièces jointes (PDF, max 20 Mo)</label>
      {attachments.length > 0 && <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
        {attachments.map((att) => (
          <div key={att.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--bg-section)', borderRadius: 8, border: '1px solid var(--border)' }}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#CC0000" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z"/><polyline points="14 2 14 8 20 8"/></svg>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{att.label || att.original_name}</div>
              <div className="soft small">{att.original_name} · {fmtSize(att.size)}</div>
            </div>
            <button type="button" onClick={() => removeAtt(att.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#CC0000', padding: 4, display: 'flex', alignItems: 'center' }} title="Supprimer" aria-label="Supprimer">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
            </button>
          </div>
        ))}
      </div>}
      <label className="btn btn-secondary" style={{ cursor: attBusy ? 'not-allowed' : 'pointer', opacity: attBusy ? 0.6 : 1, display: 'inline-block' }}>
        {attBusy ? 'Envoi en cours...' : '+ Ajouter un PDF'}
        <input type="file" accept=".pdf" disabled={attBusy} onChange={uploadAtt} style={{ display: 'none' }} />
      </label>
      <span className="soft small" style={{ marginLeft: 10 }}>Seuls les fichiers PDF sont acceptés</span>
    </div>}
    {!a.id && <p className="soft small" style={{ marginTop: 8 }}>Enregistrez d'abord l'article pour pouvoir ajouter des pièces jointes.</p>}

    <div className="row mt"><Btn kind="secondary" onClick={onClose}>Fermer</Btn><Btn busy={busy} onClick={() => save(false)} disabled={f.title.length < 3}>Enregistrer</Btn>{can('content.publish') && <Btn kind="strong" busy={busy} onClick={() => save(true)} disabled={f.title.length < 3}>Enregistrer et publier</Btn>}</div></div></Modal>;
}
