import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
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
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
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
  return <Modal title={a.id ? "Modifier l'article" : 'Nouvel article'} onClose={onClose}><div style={{ width: '100%' }}>{err && <Alert kind="err">{err}</Alert>}
    <Input label="Titre" value={f.title} onChange={set('title')} /><Select label="Rubrique" value={f.category} onChange={set('category')} options={CATS.map(([value, label]) => ({ value, label }))} />
    {!a.id && <Select label="Portée" value={f.country_id} onChange={set('country_id')} placeholder="International (toute l'UJAM)" options={countries.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }))} />}
    <Input label="Résumé (affiché dans les cartes)" value={f.excerpt ?? ''} onChange={set('excerpt')} maxLength={400} />
    <div className="field"><label htmlFor="img">Image de couverture</label>{f.image_url && <img src={fileUrl(f.image_url)} alt="" style={{ maxHeight: 120, display: 'block', marginBottom: 8 }} />}<input id="img" type="file" accept=".jpg,.jpeg,.png,.webp" onChange={async (e) => { const file = e.target.files[0]; if (file) { try { setF({ ...f, image_url: await uploadImage(file) }); } catch (x) { setErr(x.message); } } }} /></div>
    <div className="label">Contenu</div><RichText value={f.body} onChange={(body) => setF({ ...f, body })} onImage={async (file) => { try { return await uploadImage(file); } catch (x) { setErr(x.message); } }} />
    <div className="row mt"><Btn busy={busy} onClick={() => save(false)} disabled={f.title.length < 3}>Enregistrer</Btn>{can('content.publish') && <Btn kind="strong" busy={busy} onClick={() => save(true)} disabled={f.title.length < 3}>Enregistrer et publier</Btn>}<Btn kind="secondary" onClick={onClose}>Fermer</Btn></div></div></Modal>;
}
