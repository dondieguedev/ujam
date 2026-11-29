import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Async, Badge, Btn, Money, Reveal, useAsync } from '../../ui.jsx';

export default function Countries() {
  const st = useAsync(() => api.get('/public/countries'), []);
  return <section className="section"><div className="container"><h1>Les pays de l’UJAM</h1><hr className="rule" /><p style={{ maxWidth: '70ch' }}>L’Union est présente dans les pays ouverts ci-dessous. Chaque pays dispose de son bureau national, de ses départements, communes et arrondissements.</p>
    <Async state={st}>{(list) => <>
      <h2 className="mt">Pays ouverts</h2><div className="grid c3">{list.filter((c) => c.active).map((c) => <Reveal key={c.id} className="card"><h3 style={{ fontSize: 26 }}>{c.name}</h3><p>{c.members.toLocaleString('fr-FR')} membre(s)</p>{c.fee && <p className="soft">Droits d’adhésion : <b><Money amount={c.fee.amount} currency={c.fee.currency} /></b></p>}<div className="row"><Btn to={`/pays/${c.iso2}`} kind="secondary" small>Découvrir</Btn><Btn to={`/adherer?pays=${c.iso2}`} small>Adhérer</Btn></div></Reveal>)}</div>
      {!list.some((c) => c.active) && <p className="empty">Aucun pays n’est encore ouvert à l’adhésion.</p>}
      <h2 className="mt">Prochainement</h2><p className="soft">{list.filter((c) => !c.active).map((c) => c.name).join(' · ')}</p></>}</Async></div></section>;
}
