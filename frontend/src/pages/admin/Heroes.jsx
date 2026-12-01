import { useState } from 'react';
import { api, fileUrl } from '../../api.js';
import { Alert, Async, Badge, Btn, Card, Check, Input, Modal, Select, Table, useAsync, useToast } from '../../ui.jsx';
import { uploadImage } from '../../admin.jsx';

export default function Heroes() {
  const toast = useToast();
  const st = useAsync(() => api.get('/admin/heroes'), []);
  const countries = useAsync(() => api.get('/admin/countries'), []);
  const [edit, setEdit] = useState(null), [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    try {
      const b = { title: edit.title, subtitle: edit.subtitle || null, imageUrl: edit.image_url || null, linkLabel: edit.link_label || null, linkUrl: edit.link_url || null, sort: Number(edit.sort ?? 0), active: edit.active };
      if (edit.id) await api.patch(`/admin/heroes/${edit.id}`, b);
      else await api.post('/admin/heroes', { ...b, countryId: edit.country_id || null });
      setEdit(null); toast('Visuel enregistré'); st.reload();
    } catch (e) { setErr(e.message); }
  };

  const handleImageChange = async (e, setter) => {
    const f = e.target.files[0];
    if (!f) return;
    // Prévisualisation locale immédiate
    const localUrl = URL.createObjectURL(f);
    setter(prev => ({ ...prev, _preview: localUrl }));
    try {
      const uploadedUrl = await uploadImage(f);
      setter(prev => ({ ...prev, image_url: uploadedUrl, _preview: null }));
      URL.revokeObjectURL(localUrl);
    } catch (x) {
      setErr(x.message);
      setter(prev => ({ ...prev, _preview: null }));
      URL.revokeObjectURL(localUrl);
    }
  };

  const previewSrc = edit ? (edit._preview || fileUrl(edit.image_url) || null) : null;

  return <><div className="row between"><h1>Visuels d'ouverture</h1><Btn kind="strong" onClick={() => { setEdit({ title: '', subtitle: '', image_url: '', link_label: '', link_url: '', sort: 0, active: true, country_id: '' }); setErr(''); }}>Ajouter un visuel</Btn></div>
    <p className="soft">Chaque pays peut avoir ses propres visuels ; à défaut, ceux de l'UJAM (international) s'affichent. Format conseillé : 1600 × 900 px, moins de 500 Ko.</p>
    <Async state={st} empty="Aucun visuel.">{(d) => <Table rows={d} cols={[
      { label: 'Aperçu', render: (h) => h.image_url ? <img src={fileUrl(h.image_url)} alt="" style={{ width: 120, height: 68, objectFit: 'cover', borderRadius: 8 }} /> : '-' },
      { label: 'Titre', render: (h) => <b>{h.title}</b> },
      { label: 'Pays', render: (h) => h.country ?? 'International' },
      { label: 'Ordre', key: 'sort' },
      { label: 'État', render: (h) => h.active ? <Badge kind="ok">Actif</Badge> : <Badge>Masqué</Badge> },
      { label: '', actions: true, render: (h) => <div className="row"><Btn small kind="secondary" onClick={() => { setEdit(h); setErr(''); }}>Modifier</Btn><Btn small kind="secondary" onClick={async () => { try { await api.del(`/admin/heroes/${h.id}`); st.reload(); } catch (e) { toast(e.message, 'err'); } }}>Supprimer</Btn></div> }
    ]} />}</Async>
    {edit && <Modal title={edit.id ? 'Modifier le visuel' : 'Nouveau visuel'} onClose={() => setEdit(null)}>
      {err && <Alert kind="err">{err}</Alert>}
      {!edit.id && <Select label="Site concerné" value={edit.country_id} onChange={(e) => setEdit({ ...edit, country_id: e.target.value })} placeholder="International (UJAM)" options={(countries.data ?? []).filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }))} />}
      <Input label="Titre" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} />
      <Input label="Sous-titre" value={edit.subtitle ?? ''} onChange={(e) => setEdit({ ...edit, subtitle: e.target.value })} />
      <div className="field">
        <label htmlFor="himg">Image</label>
        {previewSrc && <img src={previewSrc} alt="" style={{ maxWidth: '100%', maxHeight: 140, display: 'block', marginBottom: 8, borderRadius: 8 }} />}
        <input id="himg" type="file" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => handleImageChange(e, setEdit)} />
      </div>
      <Input label="Texte du bouton" value={edit.link_label ?? ''} onChange={(e) => setEdit({ ...edit, link_label: e.target.value })} />
      <Input label="Lien du bouton" value={edit.link_url ?? ''} onChange={(e) => setEdit({ ...edit, link_url: e.target.value })} placeholder="/adherer" />
      <Input label="Ordre d'affichage" type="number" value={edit.sort ?? 0} onChange={(e) => setEdit({ ...edit, sort: e.target.value })} />
      <Check checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} label="Visuel actif" />
      <div className="row"><Btn disabled={edit.title.length < 2} onClick={save}>Enregistrer</Btn><Btn kind="secondary" onClick={() => setEdit(null)}>Annuler</Btn></div>
    </Modal>}</>;
}
