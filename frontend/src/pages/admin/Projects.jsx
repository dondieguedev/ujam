import { useLang } from '../../i18n/useLang.js';
import { useState, useEffect } from 'react';
import { api, fileUrl, qs } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Btn, Card, Input, Modal, Select, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { RichText } from '../../admin.jsx';

const SCOPE_OPTS = [
  { value: 'global',    label: 'International (toute l\'UJAM)' },
  { value: 'country',   label: 'National (un pays)' },
  { value: 'territory', label: 'Local (un territoire)' },
];

const SCOPE_LABEL = { global: 'International', country: 'National', territory: 'Local' };

const STATUS_TRANSITIONS = {
  draft:     [{ to: 'review', label: 'Soumettre', kind: 'secondary', perm: 'edit' }, { to: 'published', label: 'Publier', kind: 'strong', perm: 'publish' }, { to: 'archived', label: 'Archiver', kind: 'secondary', perm: 'publish' }],
  review:    [{ to: 'published', label: 'Publier', kind: 'strong', perm: 'publish' }, { to: 'draft', label: 'Renvoyer', kind: 'secondary', perm: 'publish' }, { to: 'archived', label: 'Archiver', kind: 'secondary', perm: 'publish' }],
  published: [{ to: 'completed', label: 'Terminer', kind: 'secondary', perm: 'publish' }, { to: 'archived', label: 'Archiver', kind: 'secondary', perm: 'publish' }],
  completed: [{ to: 'archived', label: 'Archiver', kind: 'secondary', perm: 'publish' }],
  archived:  [{ to: 'draft', label: 'Remettre en brouillon', kind: 'secondary', perm: 'publish' }],
};

export default function Projects() {
  const { l } = useLang();
  const { can } = useAuth();
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [edit, setEdit] = useState(null);

  const st = useAsync(() => api.get('/admin/projects' + qs({ status })), [status, edit === null]);
  const countries = useAsync(() => api.get('/admin/countries'), []);

  const open = async (id) => {
    if (id) {
      const p = await api.get(`/admin/projects/${id}`);
      setEdit(p);
    } else {
      setEdit({ title: '', scopeType: 'global', countryId: '', excerpt: '', body: '', image_url: null, start_date: '', end_date: '' });
    }
  };

  const setSt = async (id, newStatus) => {
    try {
      await api.post(`/admin/projects/${id}/status`, { status: newStatus });
      toast('Statut mis à jour');
      st.reload();
    } catch (e) { toast(e.message, 'err'); }
  };

  return <>
    <div className="row between">
      <h1>{l('Projets', 'Projects')}</h1>
      <Btn kind="strong" onClick={() => open(null)}>Nouveau projet</Btn>
    </div>
    <div style={{ maxWidth: 320 }}>
      <Select label="Statut" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Tous"
        options={[['draft','Brouillons'],['review','En relecture'],['published','Publiés'],['completed','Terminés'],['archived','Archivés']].map(([v,l]) => ({ value: v, label: l }))} />
    </div>
    <Async state={st} empty="Aucun projet.">
      {(d) => (
        <Table rows={d} cols={[
          { label: 'Titre', render: (p) => <b>{p.title}</b> },
          { label: 'Périmètre', render: (p) => SCOPE_LABEL[p.scope_type] ?? p.scope_type },
          { label: 'Statut', render: (p) => <StatusBadge s={p.status} /> },
          { label: 'Auteur', key: 'author' },
          { label: 'Mis à jour', render: (p) => fmtDate(p.updated_at) },
          { label: '', actions: true, render: (p) => (
            <div className="row">
              <Btn small kind="secondary" onClick={() => open(p.id)}>Modifier</Btn>
              {(STATUS_TRANSITIONS[p.status] ?? []).map((tr) => {
                const show = tr.perm === 'publish' ? can('content.publish') : true;
                return show ? (
                  <Btn key={tr.to} small kind={tr.kind} onClick={() => setSt(p.id, tr.to)}>{tr.label}</Btn>
                ) : null;
              })}
            </div>
          )},
        ]} />
      )}
    </Async>
    {edit && (
      <Editor
        p={edit}
        countries={countries.data ?? []}
        onClose={() => { setEdit(null); st.reload(); }}
      />
    )}
  </>;
}

function Editor({ p, countries, onClose }) {
  const toast = useToast();
  const { can } = useAuth();
  const [f, setF] = useState({ ...p, countryId: p.country_id ?? '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [attachments, setAttachments] = useState([]);
  const [attBusy, setAttBusy] = useState(false);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (p.id) api.get(`/admin/projects/${p.id}/attachments`).then(setAttachments).catch(() => {});
  }, [p.id]);

  const save = async (publish) => {
    setBusy(true); setErr('');
    try {
      let id = p.id;
      const payload = {
        title: f.title,
        excerpt: f.excerpt || undefined,
        body: f.body,
        imageUrl: f.image_url || null,
        startDate: f.start_date || null,
        endDate: f.end_date || null,
      };
      if (id) {
        await api.patch(`/admin/projects/${id}`, payload);
      } else {
        const created = await api.post('/admin/projects', {
          ...payload,
          scopeType: f.scopeType ?? 'global',
          countryId: f.countryId || null,
        });
        id = created.id;
      }
      if (publish) await api.post(`/admin/projects/${id}/status`, { status: 'published' });
      toast(publish ? 'Projet publié' : 'Projet enregistré');
      onClose();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const uploadCover = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await api.upload('/admin/uploads/project-cover', fd);
      setF({ ...f, image_url: r.url });
    } catch (x) { setErr(x.message); }
    e.target.value = '';
  };

  const uploadAtt = async (e) => {
    const file = e.target.files[0]; if (!file || !p.id) return;
    setAttBusy(true); setErr('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('label', file.name.replace(/\.[^.]+$/, ''));
      const row = await api.upload(`/admin/projects/${p.id}/attachments`, fd);
      setAttachments((prev) => [...prev, row]);
      toast('Fichier ajouté');
    } catch (x) { setErr(x.message); }
    setAttBusy(false);
    e.target.value = '';
  };

  const removeAtt = async (attId) => {
    if (!confirm('Supprimer cette pièce jointe ?')) return;
    try {
      await api.del(`/admin/projects/${p.id}/attachments/${attId}`);
      setAttachments((prev) => prev.filter((x) => x.id !== attId));
      toast('Pièce jointe supprimée');
    } catch (x) { toast(x.message, 'err'); }
  };

  const fmtSize = (bytes) => bytes < 1024 * 1024 ? `${Math.round(bytes / 1024)} Ko` : `${(bytes / 1024 / 1024).toFixed(1)} Mo`;

  return (
    <Modal title={p.id ? 'Modifier le projet' : 'Nouveau projet'} onClose={onClose}>
      <div style={{ width: '100%' }}>
        {err && <Alert kind="err">{err}</Alert>}

        <Input label="Titre" value={f.title} onChange={set('title')} />

        {!p.id && <>
          <Select label="Périmètre" value={f.scopeType ?? 'global'} onChange={set('scopeType')} options={SCOPE_OPTS} />
          {(f.scopeType === 'country' || f.scopeType === 'territory') && (
            <Select label="Pays" value={f.countryId} onChange={set('countryId')} placeholder="Choisissez un pays"
              options={countries.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }))} />
          )}
        </>}

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Input label="Date de début" type="date" value={f.start_date ?? ''} onChange={set('start_date')} />
          <Input label="Date de fin" type="date" value={f.end_date ?? ''} onChange={set('end_date')} />
        </div>

        <Input label="Résumé" value={f.excerpt ?? ''} onChange={set('excerpt')} maxLength={400} />

        {/* Image de couverture */}
        <div className="field">
          <label htmlFor="proj-cover">Image de couverture</label>
          {f.image_url && (
            <img src={fileUrl(f.image_url)} alt="" style={{ maxHeight: 120, display: 'block', marginBottom: 8, borderRadius: 8, objectFit: 'cover' }} />
          )}
          <input id="proj-cover" type="file" accept=".jpg,.jpeg,.png,.webp" onChange={uploadCover} />
        </div>

        {/* Contenu */}
        <div className="label">Contenu</div>
        <RichText value={f.body} onChange={(body) => setF({ ...f, body })}
          onImage={async (file) => {
            const fd = new FormData(); fd.append('file', file);
            const r = await api.upload('/admin/uploads/image', fd);
            return r.url;
          }} />

        {/* Pièces jointes */}
        {p.id && (
          <div className="field" style={{ marginTop: 24 }}>
            <label>Pièces jointes (PDF, max 20 Mo)</label>
            {attachments.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 12 }}>
                {attachments.map((att) => (
                  <div key={att.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', background: 'var(--bg-section)', borderRadius: 8, border: '1px solid var(--border)' }}>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#CC0000" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z"/><polyline points="14 2 14 8 20 8"/>
                    </svg>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{att.label || att.original_name}</div>
                      <div className="soft small">{att.original_name} · {fmtSize(att.size)}</div>
                    </div>
                    <button type="button" onClick={() => removeAtt(att.id)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#CC0000', padding: 4, display: 'flex', alignItems: 'center' }} aria-label="Supprimer">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/>
                      </svg>
                    </button>
                  </div>
                ))}
              </div>
            )}
            <label className="btn btn-secondary" style={{ cursor: attBusy ? 'not-allowed' : 'pointer', opacity: attBusy ? 0.6 : 1, display: 'inline-block' }}>
              {attBusy ? 'Envoi...' : '+ Ajouter un PDF'}
              <input type="file" accept=".pdf" disabled={attBusy} onChange={uploadAtt} style={{ display: 'none' }} />
            </label>
          </div>
        )}
        {!p.id && <p className="soft small" style={{ marginTop: 8 }}>Enregistrez d'abord le projet pour ajouter des pièces jointes.</p>}

        <div className="row mt">
          <Btn kind="secondary" onClick={onClose}>Fermer</Btn>
          <Btn busy={busy} onClick={() => save(false)} disabled={!f.title || f.title.length < 3}>Enregistrer</Btn>
          {can('content.publish') && (
            <Btn kind="strong" busy={busy} onClick={() => save(true)} disabled={!f.title || f.title.length < 3}>Enregistrer et publier</Btn>
          )}
        </div>
      </div>
    </Modal>
  );
}
