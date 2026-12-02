import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Badge, Btn, Card, Check, Select, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { MemberPicker, ReasonModal } from '../../admin.jsx';
import { TerritoryPicker } from '../../shared.jsx';

export default function Roles() {
  const { l } = useLang();
  const { user } = useAuth(); const toast = useToast();
  const cat = useAsync(() => api.get('/admin/roles/catalog'), []);
  const list = useAsync(() => api.get('/admin/roles'), []);
  const countries = useAsync(() => api.get('/admin/countries'), []);
  const [member, setMember] = useState(null), [role, setRole] = useState(''), [t, setT] = useState({}), [extra, setExtra] = useState([]), [err, setErr] = useState(''), [rev, setRev] = useState(null), [busy, setBusy] = useState(false);
  const roles = cat.data?.roles ?? [];
  const def = roles.find((r) => r.key === role);
  const mine = (() => { const names = new Set(); return names; })();
  const scopeType = def?.scope?.types?.[0];
  const assign = async () => {
    setBusy(true); setErr('');
    try {
      const c = (countries.data ?? []).find((x) => x.iso2 === t.iso);
      const scope = scopeType === 'global' ? { type: 'global' } : scopeType === 'country' ? { type: 'country', id: c?.id } : { type: 'territory', id: { 1: t.dep, 2: t.com, 3: t.arr }[def.scope.level] };
      await api.post('/admin/roles/assign', { userId: member.id, role, scope, extra: { grant: extra, deny: [] } });
      toast('Désignation enregistrée'); setMember(null); setRole(''); setExtra([]); list.reload();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const appointable = roles.filter((r) => user.is_root ? r.key !== 'root' : (cat.data?.appoints ?? {})[Object.keys(cat.data?.appoints ?? {}).find(() => false)] ?? true);
  return <><h1>Rôles et droits</h1>
    <Alert>Règle de gouvernance : chaque administrateur du niveau N+1 désigne et révoque l’administrateur du niveau N dans son périmètre, et ne peut jamais accorder un droit qu’il ne possède pas lui-même.</Alert>
    {err && <Alert kind="err">{err}</Alert>}
    <Card className="mb"><h2 style={{ fontSize: 28 }}>Désigner un responsable</h2>
      {member ? <p><b>{member.first_name} {member.last_name}</b> ({member.member_number}) <Btn small kind="secondary" onClick={() => setMember(null)}>Changer</Btn></p> : <MemberPicker onPick={setMember} />}
      {member && <><Select label="Rôle" value={role} onChange={(e) => { setRole(e.target.value); setT({}); }} placeholder="Choisissez un rôle" options={roles.filter((r) => r.key !== 'root').map((r) => ({ value: r.key, label: r.label }))} />
        {def && scopeType !== 'global' && <TerritoryPicker value={t} onChange={setT} onlyActive={false} />}
        {def && def.scope?.types?.includes('territory') && !def.scope.level && <p className="soft small">Pour un rédacteur : choisissez au minimum un pays (portée pays) ou un territoire.</p>}
        {def && <><h4>Droits du rôle</h4><p className="small">{def.perms.map((p) => <Badge key={p}>{p}</Badge>)}</p></>}
        <Btn busy={busy} disabled={!role || (scopeType === 'country' && !t.iso) || (scopeType === 'territory' && !{ 1: t.dep, 2: t.com, 3: t.arr }[def.scope.level ?? (t.arr ? 3 : t.com ? 2 : 1)])} onClick={assign}>Désigner</Btn></>}</Card>
    <h2>Désignations en cours</h2>
    <Async state={list} empty="Aucune désignation dans votre périmètre.">{(d) => <Table rows={d} cols={[{ label: 'Membre', render: (r) => <><b>{r.first_name} {r.last_name}</b><br /><span className="soft small">{r.member_number}</span></> }, { label: 'Rôle', render: (r) => roles.find((x) => x.key === r.role)?.label ?? r.role }, { label: 'Origine', render: (r) => r.source === 'mandate' ? <Badge kind="info">Mandat</Badge> : <Badge>Manuelle</Badge> }, { label: 'Depuis', render: (r) => fmtDate(r.created_at) }, { label: '', actions: true, render: (r) => <Btn small kind="secondary" onClick={() => setRev(r)}>Révoquer</Btn> }]} />}</Async>
    {rev && <ReasonModal title="Révoquer la désignation" danger submit="Révoquer" onClose={() => setRev(null)} onSubmit={async (reason) => { await api.post(`/admin/roles/${rev.id}/revoke`, { reason }); toast('Désignation révoquée'); list.reload(); }} />}</>;
}
