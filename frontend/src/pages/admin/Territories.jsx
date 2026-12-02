import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Btn, Card, Check, Field, Input, Select, Table, useAsync, useToast, Modal } from '../../ui.jsx';

export default function Territories() {
  const { l } = useLang();
  const { user } = useAuth(); const toast = useToast();
  const countries = useAsync(() => api.get('/admin/countries'), []);
  const [cid, setCid] = useState(''); const [parent, setParent] = useState(null); const [form, setForm] = useState({ name: '', code: '' }); const [edit, setEdit] = useState(null); const [csv, setCsv] = useState(''); const [err, setErr] = useState(''); const [showCsv, setShowCsv] = useState(false);
  const country = (countries.data ?? []).find((c) => c.id === cid);
  const tree = useAsync(() => (country ? api.get(`/public/territories/${country.iso2}`) : Promise.resolve([])), [cid]);
  const all = tree.data ?? [];
  const byId = Object.fromEntries(all.map((t) => [t.id, t]));
  const path = []; for (let p = parent; p; p = byId[p.parent_id]) path.unshift(p);
  const kids = all.filter((t) => (t.parent_id ?? null) === (parent?.id ?? null));
  const labels = country?.level_labels ?? ['Département', 'Commune', 'Arrondissement'];
  const level = (parent?.level ?? 0) + 1;
  const run = async (fn) => { setErr(''); try { await fn(); } catch (e) { setErr(e.message); } };
  return <><h1>{l('Territoires', 'Territories')}</h1><p className="soft">Pays → département → commune → arrondissement. Chaque unité a un code unique ; les codes composent le numéro de membre UJAM.</p>
    <div style={{ maxWidth: 420 }}><Select label="Pays" value={cid} onChange={(e) => { setCid(e.target.value); setParent(null); }} placeholder="Choisissez un pays" options={(countries.data ?? []).map((c) => ({ value: c.id, label: c.name }))} /></div>
    {err && <Alert kind="err">{err}</Alert>}
    {country && <>
      <nav aria-label="Fil d’Ariane" className="row mb"><button className="btn secondary small" onClick={() => setParent(null)}>{country.name}</button>{path.map((p) => <button key={p.id} className="btn secondary small" onClick={() => setParent(p)}>{p.name}</button>)}</nav>
      <Async state={tree}>{() => <><Table rows={kids} empty={`Aucun(e) ${labels[level - 1].toLowerCase()}.`} cols={[{ label: labels[level - 1], key: 'name' }, { label: 'Code', render: (t) => <code>{t.code}</code> }, { label: 'Sous-unités', render: (t) => all.filter((x) => x.parent_id === t.id).length }, { label: '', actions: true, render: (t) => <div className="row">{t.level < 3 && <Btn small kind="secondary" onClick={() => setParent(t)}>Ouvrir</Btn>}<Btn small kind="secondary" onClick={() => setEdit({ ...t })}>Modifier</Btn></div> }]} />
        {level <= 3 && <Card className="mt"><h3 style={{ fontSize: 24 }}>Ajouter : {labels[level - 1].toLowerCase()}</h3><div className="filters"><Input label="Nom" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /><Input label="Code (1 à 6 lettres ou chiffres)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} maxLength={6} /></div>
          <Btn disabled={!form.name || !form.code} onClick={() => run(async () => { await api.post('/admin/territories', { countryId: cid, parentId: parent?.id ?? null, ...form }); setForm({ name: '', code: '' }); toast('Ajouté'); tree.reload(); })}>Ajouter</Btn></Card>}
        <p className="mt"><Btn kind="secondary" onClick={() => setShowCsv(!showCsv)}>Importer un fichier CSV</Btn></p>
        {showCsv && <Card><p>En-tête obligatoire : <code>dep_code,dep_name,commune_code,commune_name,arr_code,arr_name</code></p><Field label="Contenu CSV">{(id) => <textarea id={id} value={csv} onChange={(e) => setCsv(e.target.value)} style={{ minHeight: 160, fontFamily: 'monospace' }} />}</Field><input type="file" accept=".csv,text/csv" onChange={async (e) => { const f = e.target.files[0]; if (f) setCsv(await f.text()); }} /><div className="mt"><Btn onClick={() => run(async () => { const r = await api.post('/admin/territories/import', { countryId: cid, csv }); toast(`${r.created} unité(s) créée(s)`); setCsv(''); setShowCsv(false); tree.reload(); })} disabled={csv.length < 10}>Importer</Btn></div></Card>}</>}</Async></>}
    {edit && <Modal title="Modifier l’unité" onClose={() => setEdit(null)}><Input label="Nom" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
      <Input label="Code" value={edit.code} disabled={!user.is_root} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} hint={user.is_root ? 'Un changement de code ne modifie pas les numéros de membre déjà attribués.' : 'Seul le super-administrateur peut modifier un code.'} />
      <Check checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} label="Unité active (visible dans les formulaires)" />
      <div className="row"><Btn onClick={() => run(async () => { await api.patch(`/admin/territories/${edit.id}`, { name: edit.name, code: edit.code, active: edit.active }); setEdit(null); toast('Enregistré'); tree.reload(); })}>Enregistrer</Btn><Btn kind="secondary" onClick={() => setEdit(null)}>Annuler</Btn></div></Modal>}</>;
}
