import { api, qs } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Bars, Card, Columns, Money, Select, useAsync } from '../../ui.jsx';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

const M = ({ n, l }) => <Card className="metric"><b>{n ?? '-'}</b><span>{l}</span></Card>;
export default function Dashboard() {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage === 'en' ? 'en-GB' : 'fr-FR';
  const { can } = useAuth();
  const [country, setCountry] = useState('');
  const countries = useAsync(() => api.get('/admin/countries'), []);
  const st = useAsync(() => api.get('/admin/stats/overview' + qs({ countryId: country })), [country]);
  return <><h1>{t('admin.dashboard')}</h1>
    <div style={{ maxWidth: 380 }}><Select label={t('common.country')} value={country} onChange={(e) => setCountry(e.target.value)} placeholder={t('common.allCountries')} options={(countries.data ?? []).filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }))} /></div>
    <Async state={st}>{(d) => <>
      <div className="grid c3" style={{ gap: 20 }}>
        <M n={d.members.total.toLocaleString(locale)} l={t('home.membersActive')} />
        <M n={d.members.new_30d} l={i18n.resolvedLanguage === 'en' ? 'New members (30 days)' : 'Nouveaux membres (30 jours)'} />
        <M n={d.adhesions.prospects} l={i18n.resolvedLanguage === 'en' ? 'Memberships awaiting payment' : 'Adhésions en attente de paiement'} />
        <M n={d.adhesions.conversion_pct != null ? d.adhesions.conversion_pct + ' %' : '-'} l={i18n.resolvedLanguage === 'en' ? 'Paid memberships' : 'Adhésions payées'} />
        <M n={`${d.bureaus.complete} / ${d.bureaus.total}`} l={i18n.resolvedLanguage === 'en' ? 'Complete bureaus' : 'Bureaux complets'} />
        <M n={d.bureaus.expiring_90d} l={i18n.resolvedLanguage === 'en' ? 'Mandates expiring in 90 days' : 'Mandats à échéance sous 90 jours'} />
        <M n={d.calls.open} l={i18n.resolvedLanguage === 'en' ? 'Open calls' : 'Appels ouverts'} />
        <M n={d.calls.to_review} l={i18n.resolvedLanguage === 'en' ? 'Applications to review' : 'Candidatures à étudier'} />
        {d.finances && <M n={d.finances.pending ?? '-'} l={i18n.resolvedLanguage === 'en' ? 'Pending payments' : 'Paiements en attente'} />}
      </div>
      {d.bureaus.incomplete > 0 && <Alert kind="warn" style={{ marginTop: 24 }}><b>{d.bureaus.incomplete} {i18n.resolvedLanguage === 'en' ? 'incomplete bureau(s)' : 'bureau(x) incomplet(s)'}</b></Alert>}
      <div className="grid c2 mt">
        <Card><h3 style={{ fontSize: 24 }}>{i18n.resolvedLanguage === 'en' ? 'New members per month' : 'Nouveaux membres par mois'}</h3>{d.members.monthly.length ? <Columns rows={d.members.monthly} labelKey="m" valueKey="n" /> : <p className="empty">{i18n.resolvedLanguage === 'en' ? 'No data yet.' : 'Pas encore de données.'}</p>}</Card>
        <Card><h3 style={{ fontSize: 24 }}>{i18n.resolvedLanguage === 'en' ? 'Members by country' : 'Membres par pays'}</h3>{d.members.by_country.length ? <Bars rows={d.members.by_country} labelKey="country" valueKey="n" /> : <p className="empty">{i18n.resolvedLanguage === 'en' ? 'No data yet.' : 'Pas encore de données.'}</p>}</Card>
        <Card><h3 style={{ fontSize: 24 }}>{i18n.resolvedLanguage === 'en' ? 'Age distribution' : 'Répartition par âge'}</h3>{d.members.by_age.length ? <Bars rows={d.members.by_age} labelKey="band" valueKey="n" /> : <p className="empty">{i18n.resolvedLanguage === 'en' ? 'No data yet.' : 'Pas encore de données.'}</p>}</Card>
        <Card><h3 style={{ fontSize: 24 }}>{i18n.resolvedLanguage === 'en' ? 'Gender distribution' : 'Répartition par sexe'}</h3>{d.members.by_sex.length ? <Bars rows={d.members.by_sex.map((x) => ({ ...x, sex: i18n.resolvedLanguage === 'en' ? { F: 'Female', M: 'Male', X: 'Other', '?': 'Unknown' }[x.sex] : { F: 'Femmes', M: 'Hommes', X: 'Autre', '?': 'Non précisé' }[x.sex] }))} labelKey="sex" valueKey="n" /> : <p className="empty">{i18n.resolvedLanguage === 'en' ? 'No data yet.' : 'Pas encore de données.'}</p>}</Card>
        {d.finances && <Card><h3 style={{ fontSize: 24 }}>{i18n.resolvedLanguage === 'en' ? 'Revenue' : 'Encaissements'}</h3>{d.finances.by_currency.length ? d.finances.by_currency.map((c) => <p key={c.currency} style={{ fontSize: 24, margin: '0 0 8px' }}><b><Money amount={c.total} currency={c.currency} /></b> <span className="soft small">({c.n} {i18n.resolvedLanguage === 'en' ? 'payments' : 'paiements'})</span></p>) : <p className="empty">{i18n.resolvedLanguage === 'en' ? 'No revenue yet.' : 'Aucun encaissement.'}</p>}</Card>}
        {d.system && <Card><h3 style={{ fontSize: 24 }}>{i18n.resolvedLanguage === 'en' ? 'System' : 'Système'}</h3><dl className="kv"><dt>{i18n.resolvedLanguage === 'en' ? 'Open countries' : 'Pays ouverts'}</dt><dd>{d.system.countries_active} / {d.system.countries_total}</dd><dt>{i18n.resolvedLanguage === 'en' ? 'Blocked accounts' : 'Comptes bloqués'}</dt><dd>{d.system.blocked_accounts}</dd><dt>{i18n.resolvedLanguage === 'en' ? 'Failed sends (7d)' : 'Envois en échec (7 j)'}</dt><dd>{d.system.notifications_failed_7d}</dd><dt>{i18n.resolvedLanguage === 'en' ? 'Proofs to verify' : 'Preuves à vérifier'}</dt><dd>{d.system.proofs_waiting}</dd><dt>{i18n.resolvedLanguage === 'en' ? 'Audit events (24h)' : 'Actions tracées (24 h)'}</dt><dd>{d.system.audit_24h}</dd><dt>{i18n.resolvedLanguage === 'en' ? 'Email / WhatsApp' : 'E-mail / WhatsApp'}</dt><dd>{d.system.mail} / {d.system.whatsapp}</dd></dl></Card>}
      </div>
      {(can('data.export') || can('data.export_limited')) && <p className="mt"><a className="btn secondary" href={`/api/admin/export/members.csv${country ? `?countryId=${country}` : ''}`}>{i18n.resolvedLanguage === 'en' ? 'Export members (CSV)' : 'Exporter les membres (CSV)'}</a></p>}
    </>}</Async></>;
}
export default function Dashboard() {
  const { can } = useAuth();
  const [country, setCountry] = useState('');
  const countries = useAsync(() => api.get('/admin/countries'), []);
  const st = useAsync(() => api.get('/admin/stats/overview' + qs({ countryId: country })), [country]);
  return <><h1>Tableau de bord</h1>
    <div style={{ maxWidth: 380 }}><Select label="Pays" value={country} onChange={(e) => setCountry(e.target.value)} placeholder="Tous les pays de mon périmètre" options={(countries.data ?? []).filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }))} /></div>
    <Async state={st}>{(d) => <>
      <div className="grid c3" style={{ gap: 20 }}>
        <M n={d.members.total.toLocaleString('fr-FR')} l="membres actifs" /><M n={d.members.new_30d} l="nouveaux membres (30 jours)" /><M n={d.adhesions.prospects} l="adhésions en attente de paiement" />
        <M n={d.adhesions.conversion_pct != null ? d.adhesions.conversion_pct + ' %' : '-'} l="adhésions payées" />
        <M n={`${d.bureaus.complete} / ${d.bureaus.total}`} l="bureaux complets" /><M n={d.bureaus.expiring_90d} l="mandats à échéance sous 90 jours" />
        <M n={d.calls.open} l="appels ouverts" /><M n={d.calls.to_review} l="candidatures à étudier" />
        {d.finances && <M n={d.finances.pending ?? '-'} l="paiements en attente" />}</div>
      {d.bureaus.incomplete > 0 && <Alert kind="warn" style={{ marginTop: 24 }}><b>{d.bureaus.incomplete} bureau(x) incomplet(s)</b> dans votre périmètre.</Alert>}
      <div className="grid c2 mt">
        <Card><h3 style={{ fontSize: 24 }}>Nouveaux membres par mois</h3>{d.members.monthly.length ? <Columns rows={d.members.monthly} labelKey="m" valueKey="n" /> : <p className="empty">Pas encore de données.</p>}</Card>
        <Card><h3 style={{ fontSize: 24 }}>Membres par pays</h3>{d.members.by_country.length ? <Bars rows={d.members.by_country} labelKey="country" valueKey="n" /> : <p className="empty">Pas encore de données.</p>}</Card>
        <Card><h3 style={{ fontSize: 24 }}>Répartition par âge</h3>{d.members.by_age.length ? <Bars rows={d.members.by_age} labelKey="band" valueKey="n" /> : <p className="empty">Pas encore de données.</p>}</Card>
        <Card><h3 style={{ fontSize: 24 }}>Répartition par sexe</h3>{d.members.by_sex.length ? <Bars rows={d.members.by_sex.map((x) => ({ ...x, sex: { F: 'Femmes', M: 'Hommes', X: 'Autre', '?': 'Non précisé' }[x.sex] }))} labelKey="sex" valueKey="n" /> : <p className="empty">Pas encore de données.</p>}</Card>
        {d.finances && <Card><h3 style={{ fontSize: 24 }}>Encaissements</h3>{d.finances.by_currency.length ? d.finances.by_currency.map((c) => <p key={c.currency} style={{ fontSize: 24, margin: '0 0 8px' }}><b><Money amount={c.total} currency={c.currency} /></b> <span className="soft small">({c.n} paiements)</span></p>) : <p className="empty">Aucun encaissement.</p>}{d.finances.avg_days_to_pay != null && <p className="soft">Délai moyen de paiement : {d.finances.avg_days_to_pay} jour(s)</p>}</Card>}
        {d.system && <Card><h3 style={{ fontSize: 24 }}>Système</h3><dl className="kv"><dt>Pays ouverts</dt><dd>{d.system.countries_active} / {d.system.countries_total}</dd><dt>Comptes bloqués</dt><dd>{d.system.blocked_accounts}</dd><dt>Envois en échec (7 j)</dt><dd>{d.system.notifications_failed_7d}</dd><dt>Preuves à vérifier</dt><dd>{d.system.proofs_waiting}</dd><dt>Actions tracées (24 h)</dt><dd>{d.system.audit_24h}</dd><dt>E-mail / WhatsApp</dt><dd>{d.system.mail} / {d.system.whatsapp}</dd></dl></Card>}</div>
      {(can('data.export') || can('data.export_limited')) && <p className="mt"><a className="btn secondary" href={`/api/admin/export/members.csv${country ? `?countryId=${country}` : ''}`}>Exporter les membres (CSV)</a></p>}</>}</Async></>;
}
