import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api, fileUrl } from '../../api.js';
import { Alert, Async, Btn, Card, Check, Input, Modal, Select, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';

const SCOPE_OPTS = [
  { value: 'global',  label: 'International' },
  { value: 'country', label: 'National (par pays)' },
];

export default function Partners() {
  const { l } = useLang();
  const toast = useToast();
  const [edit, setEdit] = useState(null);
  const st = useAsync(() => api.get('/admin/partners'), [edit === null]);
  const countries = useAsync(() => api.get('/admin/countries'), []);

  const open = (p) => setEdit(p ?? {
    name: '', scopeType: 'global', countryId: '', description: '', websiteUrl: '', logo_url: null, active: true, sort: 0,
  });

  const del = async (id, name) => {
    if (!confirm(`Supprimer le partenaire "${name}" ?`)) return;
    try { await api.del(`/admin/partners/${id}`); toast('Partenaire supprimé'); st.reload(); }
    catch (e) { toast(e.message, 'err'); }
  };

  return <>
    <div className="row between">
      <h1>{l('Partenaires', 'Partners')}</h1>
      <Btn kind="strong" onClick={() => open(null)}>+ Nouveau partenaire</Btn>
    </div>
    <Async state={st} empty="Aucun partenaire.">
      {(rows) => (
        <Table rows={rows} cols={[
          { label: 'Logo', render: (r) => r.logo_url
            ? <img src={fileUrl(r.logo_url)} alt="" style={{ height: 40, maxWidth: 80, objectFit: 'contain', borderRadius: 4 }} />
            : <span className="soft small">-</span> },
          { label: 'Nom', render: (r) => <><b>{r.name}</b>{r.website_url && <><br /><a href={r.website_url} target="_blank" rel="noopener noreferrer" className="soft small">{r.website_url}</a></>}</> },
          { label: 'Type', render: (r) => r.scope_type === 'global' ? 'International' : `National - ${r.country_name ?? ''}` },
          { label: 'Statut', render: (r) => r.active ? <span style={{ color: 'var(--link)', fontWeight: 700 }}>Actif</span> : <span className="soft">Inactif</span> },
          { label: 'Ordre', key: 'sort' },
          { label: '', actions: true, render: (r) => (
            <div className="row">
              <Btn small kind="secondary" onClick={() => open(r)}>Modifier</Btn>
              <Btn small kind="secondary" onClick={() => del(r.id, r.name)}>Supprimer</Btn>
            </div>
          )},
        ]} />
      )}
    </Async>
    {edit && (
      <PartnerEditor
        p={edit}
        countries={countries.data ?? []}
        onClose={() => { setEdit(null); st.reload(); }}
      />
    )}
  </>;
}

function PartnerEditor({ p, countries, onClose }) {
  const toast = useToast();
  const [f, setF] = useState({
    name:        p.name ?? '',
    scopeType:   p.scope_type ?? p.scopeType ?? 'global',
    countryId:   p.country_id ?? p.countryId ?? '',
    description: p.description ?? '',
    websiteUrl:  p.website_url ?? p.websiteUrl ?? '',
    logo_url:    p.logo_url ?? null,
    active:      p.active !== undefined ? p.active : true,
    sort:        p.sort ?? 0,
  });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const uploadLogo = async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const fd = new FormData(); fd.append('file', file);
      const r = await api.upload('/admin/uploads/partner-logo', fd);
      setF({ ...f, logo_url: r.url });
    } catch (x) { setErr(x.message); }
    e.target.value = '';
  };

  const save = async () => {
    setBusy(true); setErr('');
    try {
      const payload = {
        name:        f.name,
        scopeType:   f.scopeType,
        countryId:   f.scopeType === 'country' ? (f.countryId || null) : null,
        description: f.description || undefined,
        websiteUrl:  f.websiteUrl || null,
        logoUrl:     f.logo_url || null,
        active:      f.active,
        sort:        Number(f.sort) || 0,
      };
      if (p.id) await api.patch(`/admin/partners/${p.id}`, payload);
      else      await api.post('/admin/partners', payload);
      toast(p.id ? 'Partenaire mis à jour' : 'Partenaire créé');
      onClose();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <Modal title={p.id ? 'Modifier le partenaire' : 'Nouveau partenaire'} onClose={onClose}>
      <div style={{ width: '100%' }}>
        {err && <Alert kind="err">{err}</Alert>}

        <Input label="Nom" value={f.name} onChange={set('name')} />
        <Select label="Type" value={f.scopeType} onChange={set('scopeType')} options={SCOPE_OPTS} />
        {f.scopeType === 'country' && (
          <Select label="Pays" value={f.countryId} onChange={set('countryId')} placeholder="Choisissez un pays"
            options={countries.map((c) => ({ value: c.id, label: c.name }))} />
        )}
        <Input label="Site web" type="url" value={f.websiteUrl} onChange={set('websiteUrl')} hint="https://..." />

        {/* Logo */}
        <div className="field">
          <label htmlFor="partner-logo">Logo (JPG, PNG, WebP, SVG - 2 Mo max)</label>
          {f.logo_url && (
            <div style={{ marginBottom: 10, display: 'flex', alignItems: 'center', gap: 12 }}>
              <img src={fileUrl(f.logo_url)} alt="Logo" style={{ height: 60, maxWidth: 120, objectFit: 'contain', borderRadius: 6, border: '1px solid var(--border)' }} />
              <Btn small kind="secondary" onClick={() => setF({ ...f, logo_url: null })}>Supprimer</Btn>
            </div>
          )}
          <input id="partner-logo" type="file" accept=".jpg,.jpeg,.png,.webp,.svg" onChange={uploadLogo} />
        </div>

        <div className="field">
          <label htmlFor="partner-desc">Description</label>
          <textarea id="partner-desc" value={f.description} onChange={set('description')} maxLength={2000} style={{ minHeight: 100 }} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          <Input label="Ordre d'affichage" type="number" value={f.sort} onChange={set('sort')} hint="0 = en premier" />
          <div className="field" style={{ display: 'flex', alignItems: 'flex-end', paddingBottom: 4 }}>
            <Check checked={!!f.active} onChange={set('active')} label="Partenaire actif (visible publiquement)" />
          </div>
        </div>

        <div className="row mt">
          <Btn kind="secondary" onClick={onClose}>Annuler</Btn>
          <Btn busy={busy} onClick={save} disabled={!f.name || f.name.length < 2}>Enregistrer</Btn>
        </div>
      </div>
    </Modal>
  );
}
