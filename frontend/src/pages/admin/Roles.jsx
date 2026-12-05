import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Badge, Btn, Card, Check, Select, Table, fmtDate, useAsync, useToast, Modal } from '../../ui.jsx';
import { MemberPicker, ReasonModal } from '../../admin.jsx';
import { TerritoryPicker } from '../../shared.jsx';

const ALL_PERMS = [
  'config.manage', 'country.toggle', 'country.hero', 'fee.default', 'fee.country',
  'page.hide', 'role.assign', 'bureau.manage', 'call.manage', 'call.review',
  'payment.view', 'payment.status', 'payment.validate', 'account.block',
  'account.block_request', 'account.delete', 'content.publish', 'content.edit',
  'partner.manage', 'project.manage',
  'stats.view', 'audit.view', 'data.export', 'data.export_limited', 'users.view',
  'territory.manage', 'invite.manage',
];

const PERM_LABELS = {
  'config.manage':       'Gérer la configuration',
  'country.toggle':      'Activer/désactiver un pays',
  'country.hero':        'Gérer les visuels d\'ouverture',
  'fee.default':         'Définir les frais par défaut',
  'fee.country':         'Définir les frais par pays',
  'page.hide':           'Masquer des pages',
  'role.assign':         'Attribuer des rôles',
  'bureau.manage':       'Gérer les bureaux et mandats',
  'call.manage':         'Gérer les appels à candidature',
  'call.review':         'Étudier les candidatures',
  'payment.view':        'Voir les paiements',
  'payment.status':      'Voir le statut des paiements',
  'payment.validate':    'Valider les paiements',
  'account.block':       'Suspendre/bloquer des comptes',
  'account.block_request': 'Demander une suspension',
  'account.delete':      'Supprimer des comptes',
  'content.publish':     'Publier des contenus',
  'content.edit':        'Rédiger des contenus',
  'partner.manage':      'Gérer les partenaires',
  'project.manage':      'Gérer les projets',
  'stats.view':          'Voir les statistiques',
  'audit.view':          'Voir le journal d\'audit',
  'data.export':         'Exporter les données',
  'data.export_limited': 'Exporter les données (limité)',
  'users.view':          'Voir les membres',
  'territory.manage':    'Gérer les territoires',
  'invite.manage':       'Envoyer des invitations',
};

export default function Roles() {
  const { l } = useLang();
  const { user } = useAuth(); const toast = useToast();
  const cat = useAsync(() => api.get('/admin/roles/catalog'), []);
  const list = useAsync(() => api.get('/admin/roles'), []);
  const countries = useAsync(() => api.get('/admin/countries'), []);
  const [member, setMember] = useState(null), [role, setRole] = useState('');
  const [t, setT] = useState({}), [err, setErr] = useState(''), [rev, setRev] = useState(null);
  const [busy, setBusy] = useState(false);
  const [editExtra, setEditExtra] = useState(null); // { ra, roleDef }
  const [grantPerms, setGrantPerms] = useState([]);
  const [denyPerms, setDenyPerms] = useState([]);

  const roles = cat.data?.roles ?? [];
  const def = roles.find((r) => r.key === role);
  const scopeType = def?.scope?.types?.[0];

  const togglePerm = (list, setList, perm) => {
    setList((prev) => prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]);
  };

  const assign = async () => {
    setBusy(true); setErr('');
    try {
      const c = (countries.data ?? []).find((x) => x.iso2 === t.iso);
      const scope = scopeType === 'global' ? { type: 'global' }
        : scopeType === 'country' ? { type: 'country', id: c?.id }
        : { type: 'territory', id: { 1: t.dep, 2: t.com, 3: t.arr }[def.scope.level] };
      await api.post('/admin/roles/assign', {
        userId: member.id, role, scope,
        extra: { grant: grantPerms, deny: denyPerms },
      });
      toast('Désignation enregistrée');
      setMember(null); setRole(''); setGrantPerms([]); setDenyPerms([]);
      list.reload();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const saveExtra = async () => {
    setBusy(true); setErr('');
    try {
      // Révoquer et recréer avec les nouveaux extra
      await api.post(`/admin/roles/${editExtra.ra.id}/revoke`, { reason: 'Mise à jour des droits individuels' });
      const c = (countries.data ?? []).find((x) => x.id === editExtra.ra.scope_id);
      const scope = editExtra.ra.scope_type === 'global' ? { type: 'global' }
        : editExtra.ra.scope_type === 'country' ? { type: 'country', id: editExtra.ra.scope_id }
        : { type: 'territory', id: editExtra.ra.scope_id };
      await api.post('/admin/roles/assign', {
        userId: editExtra.ra.user_id,
        role: editExtra.ra.role,
        scope,
        extra: { grant: grantPerms, deny: denyPerms },
      });
      toast('Droits mis à jour');
      setEditExtra(null); setGrantPerms([]); setDenyPerms([]);
      list.reload();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const openEdit = (ra) => {
    const roleDef = roles.find((r) => r.key === ra.role);
    setEditExtra({ ra, roleDef });
    // extra_permissions peut arriver comme string JSON depuis MySQL
    const ep = typeof ra.extra_permissions === 'string'
      ? JSON.parse(ra.extra_permissions || '{}')
      : (ra.extra_permissions ?? {});
    setGrantPerms(ep.grant ?? []);
    setDenyPerms(ep.deny ?? []);
    setErr('');
  };

  return <>
    <h1>Rôles et droits</h1>
    <Alert>
      Règle de gouvernance : chaque administrateur du niveau N+1 désigne l'administrateur du niveau N dans son périmètre.
      Vous pouvez aussi accorder ou retirer des droits spécifiques à un membre au-delà de son rôle.
    </Alert>
    {err && <Alert kind="err">{err}</Alert>}

    {/* ── Désigner ── */}
    <Card className="mb">
      <h2 style={{ fontSize: 28 }}>Désigner un responsable</h2>
      {member
        ? <p><b>{member.first_name} {member.last_name}</b> ({member.member_number}) <Btn small kind="secondary" onClick={() => setMember(null)}>Changer</Btn></p>
        : <MemberPicker onPick={setMember} />}

      {member && <>
        <Select label="Rôle" value={role} onChange={(e) => { setRole(e.target.value); setT({}); setGrantPerms([]); setDenyPerms([]); }}
          placeholder="Choisissez un rôle"
          options={roles.filter((r) => r.key !== 'root').map((r) => ({ value: r.key, label: r.label }))} />

        {def && scopeType !== 'global' && <TerritoryPicker value={t} onChange={setT} onlyActive={false} />}

        {def && <>
          <h4 style={{ marginTop: 20 }}>Droits inclus dans le rôle <span className="soft">({def.label})</span></h4>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 16 }}>
            {def.perms.map((p) => (
              <span key={p} style={{ padding: '3px 10px', borderRadius: 20, background: 'var(--bg-section)', border: '1px solid var(--border)', fontSize: 14 }}>
                {PERM_LABELS[p] ?? p}
              </span>
            ))}
          </div>

          <PermEditor
            rolePerms={def.perms}
            grantPerms={grantPerms}
            denyPerms={denyPerms}
            onToggleGrant={(p) => togglePerm(grantPerms, setGrantPerms, p)}
            onToggleDeny={(p) => togglePerm(denyPerms, setDenyPerms, p)}
          />
        </>}

        <Btn busy={busy}
          disabled={!role || (scopeType === 'country' && !t.iso) || (scopeType === 'territory' && !{ 1: t.dep, 2: t.com, 3: t.arr }[def?.scope?.level ?? (t.arr ? 3 : t.com ? 2 : 1)])}
          onClick={assign}>
          Désigner
        </Btn>
      </>}
    </Card>

    {/* ── Liste ── */}
    <h2>Désignations en cours</h2>
    <Async state={list} empty="Aucune désignation dans votre périmètre.">
      {(d) => (
        <Table rows={d} cols={[
          { label: 'Membre', render: (r) => <><b>{r.first_name} {r.last_name}</b><br /><span className="soft small">{r.member_number}</span></> },
          { label: 'Rôle', render: (r) => roles.find((x) => x.key === r.role)?.label ?? r.role },
          { label: 'Droits ajoutés/retirés', render: (r) => {
            const ep = typeof r.extra_permissions === 'string' ? JSON.parse(r.extra_permissions || '{}') : (r.extra_permissions ?? {});
            const g = ep.grant ?? [];
            const dn = ep.deny ?? [];
            return <>{g.map((p) => <Badge key={p} kind="ok" style={{ margin: '1px', fontSize: 12 }}>+{PERM_LABELS[p] ?? p}</Badge>)}{dn.map((p) => <Badge key={p} kind="err" style={{ margin: '1px', fontSize: 12 }}>−{PERM_LABELS[p] ?? p}</Badge>)}{!g.length && !dn.length && <span className="soft small">-</span>}</>
          }},
          { label: 'Origine', render: (r) => r.source === 'mandate' ? <Badge kind="info">Mandat</Badge> : <Badge>Manuelle</Badge> },
          { label: 'Depuis', render: (r) => fmtDate(r.created_at) },
          { label: '', actions: true, render: (r) => (
            <div className="row">
              <Btn small kind="secondary" onClick={() => openEdit(r)}>Droits</Btn>
              <Btn small kind="secondary" onClick={() => setRev(r)}>Révoquer</Btn>
            </div>
          )},
        ]} />
      )}
    </Async>

    {/* ── Modal édition droits ── */}
    {editExtra && (
      <Modal title={`Droits de ${editExtra.ra.first_name} ${editExtra.ra.last_name}`} onClose={() => setEditExtra(null)}>
        <div style={{ width: '100%' }}>
          {err && <Alert kind="err">{err}</Alert>}
          <p className="soft">Rôle actuel : <strong>{roles.find((r) => r.key === editExtra.ra.role)?.label ?? editExtra.ra.role}</strong></p>
          <PermEditor
            rolePerms={editExtra.roleDef?.perms ?? []}
            grantPerms={grantPerms}
            denyPerms={denyPerms}
            onToggleGrant={(p) => togglePerm(grantPerms, setGrantPerms, p)}
            onToggleDeny={(p) => togglePerm(denyPerms, setDenyPerms, p)}
          />
          <div className="row mt">
            <Btn kind="secondary" onClick={() => setEditExtra(null)}>Annuler</Btn>
            <Btn busy={busy} onClick={saveExtra}>Enregistrer</Btn>
          </div>
        </div>
      </Modal>
    )}

    {rev && (
      <ReasonModal title="Révoquer la désignation" danger submit="Révoquer" onClose={() => setRev(null)}
        onSubmit={async (reason) => { await api.post(`/admin/roles/${rev.id}/revoke`, { reason }); toast('Désignation révoquée'); list.reload(); }} />
    )}
  </>;
}

/** Composant d'édition des droits supplémentaires (grant) et retirés (deny) */
function PermEditor({ rolePerms, grantPerms, denyPerms, onToggleGrant, onToggleDeny }) {
  const roleSet = new Set(Array.isArray(rolePerms) ? rolePerms : []);

  // Droits hors du rôle (à accorder en plus)
  const extraPerms = ALL_PERMS.filter((p) => !roleSet.has(p));
  // Droits du rôle (à retirer)
  const rolePermsList = ALL_PERMS.filter((p) => roleSet.has(p));

  return (
    <div style={{ marginBottom: 16 }}>
      {extraPerms.length > 0 && <>
        <h4 style={{ marginTop: 16, color: 'var(--link)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6, verticalAlign: 'middle' }}><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
          Accorder des droits supplémentaires
        </h4>
        <p className="soft small">Ces droits s'ajoutent à ceux du rôle.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {extraPerms.map((p) => (
            <label key={p} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '6px 10px', borderRadius: 8, background: grantPerms.includes(p) ? 'var(--bg-section)' : 'transparent', border: `1px solid ${grantPerms.includes(p) ? 'var(--link)' : 'var(--border)'}` }}>
              <input type="checkbox" checked={grantPerms.includes(p)} onChange={() => onToggleGrant(p)} />
              <span>{PERM_LABELS[p] ?? p}</span>
              <Badge kind="ok" style={{ marginLeft: 'auto', fontSize: 12 }}>+</Badge>
            </label>
          ))}
        </div>
      </>}

      {rolePermsList.length > 0 && <>
        <h4 style={{ marginTop: 20, color: 'var(--ujam-erreur, #CC0000)' }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6, verticalAlign: 'middle' }}><circle cx="12" cy="12" r="10"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
          Retirer des droits du rôle
        </h4>
        <p className="soft small">Ces droits seront retirés même s'ils font partie du rôle.</p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rolePermsList.map((p) => (
            <label key={p} style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '6px 10px', borderRadius: 8, background: denyPerms.includes(p) ? '#fff0f0' : 'transparent', border: `1px solid ${denyPerms.includes(p) ? '#CC0000' : 'var(--border)'}` }}>
              <input type="checkbox" checked={denyPerms.includes(p)} onChange={() => onToggleDeny(p)} />
              <span style={{ textDecoration: denyPerms.includes(p) ? 'line-through' : 'none' }}>{PERM_LABELS[p] ?? p}</span>
              <Badge kind="err" style={{ marginLeft: 'auto', fontSize: 12 }}>−</Badge>
            </label>
          ))}
        </div>
      </>}
    </div>
  );
}
