import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Badge, Btn, Input, Modal, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { ReasonModal, RichText, uploadImage } from '../../admin.jsx';

export default function Pages() {
  const { l } = useLang();
  const { can } = useAuth(); const toast = useToast();
  const st = useAsync(() => api.get('/admin/pages'), []);
  const [edit, setEdit] = useState(null), [hide, setHide] = useState(null);
  return <><h1>{l('Pages', 'Pages')}</h1><p className="soft">Une page masquée disparaît des menus et devient inaccessible au public ; elle reste modifiable ici.</p>
    <Async state={st}>{(d) => <Table rows={d} cols={[{ label: 'Page', render: (p) => <b>{p.title}</b> }, { label: 'Adresse', render: (p) => <code>/p/{p.slug}</code> }, { label: 'Menu', render: (p) => p.menu_group ?? '-' }, { label: 'Visibilité', render: (p) => p.hidden ? <Badge kind="err">Masquée</Badge> : <Badge kind="ok">Visible</Badge> }, { label: 'Mise à jour', render: (p) => fmtDate(p.updated_at) },
      { label: '', actions: true, render: (p) => <div className="row"><Btn small kind="secondary" onClick={async () => setEdit(await api.get(`/admin/pages/${p.id}`))}>Modifier</Btn>{can('page.hide') && (p.hidden ? <Btn small onClick={async () => { await api.post(`/admin/pages/${p.id}/hide`, { hidden: false }).catch((e) => toast(e.message, 'err')); st.reload(); }}>Rendre visible</Btn> : <Btn small kind="secondary" onClick={() => setHide(p)}>Masquer</Btn>)}</div> }]} />}</Async>
    {edit && <PageEditor p={edit} onClose={() => { setEdit(null); st.reload(); }} />}
    {hide && <ReasonModal title={`Masquer : ${hide.title}`} onClose={() => setHide(null)} onSubmit={async (reason) => { await api.post(`/admin/pages/${hide.id}/hide`, { hidden: true, reason }); toast('Page masquée'); st.reload(); }} />}</>;
}
function PageEditor({ p, onClose }) {
  const toast = useToast(); const [f, setF] = useState({ title: p.title, body: p.body }), [err, setErr] = useState('');
  return <Modal title={`Modifier : ${p.title}`} onClose={onClose}><div style={{ width: '100%' }}>{err && <Alert kind="err">{err}</Alert>}<Input label="Titre" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /><div className="label">Contenu</div>
    <RichText value={f.body} onChange={(body) => setF({ ...f, body })} onImage={async (file) => { try { return await uploadImage(file); } catch (x) { setErr(x.message); } }} />
    <div className="row mt"><Btn onClick={async () => { try { await api.patch(`/admin/pages/${p.id}`, f); toast('Page enregistrée'); onClose(); } catch (e) { setErr(e.message); } }}>Enregistrer</Btn><Btn kind="secondary" onClick={onClose}>Fermer</Btn></div></div></Modal>;
}
