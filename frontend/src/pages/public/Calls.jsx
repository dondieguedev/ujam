import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, qs } from '../../api.js';
import { Async, Badge, Btn, Select, Reveal, fmtDate, useAsync } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

export const LEVEL = {
  national: 'Bureau national',
  departmental: 'Bureau departmental',
  communal: 'Bureau communal',
  territorial: 'Bureau territorial',
};

export default function Calls() {
  const { t } = useTranslation();
  const [iso, setIso] = useState(''), [type, setType] = useState('');
  const countries = useAsync(() => api.get('/public/countries'), []);
  const st = useAsync(() => api.get('/public/calls' + qs({ country: iso, type })), [iso, type]);

  useSeo({
    title: "Appels à candidature",
    description: "Postulez aux appels à candidature de l'UJAM : bureaux nationaux, départementaux, communaux et territoriaux dans toute l'Afrique et Madagascar.",
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Appels à candidature' }]),
  });

  return (
    <section className="section">
      <div className="container">
        <h1>{t('calls.title')}</h1>
        <hr className="rule" />
        <div className="filters">
          <Select label={t('common.country')} value={iso} onChange={(e) => setIso(e.target.value)} placeholder={t('common.allCountries')} options={(countries.data ?? []).filter((c) => c.active).map((c) => ({ value: c.iso2, label: c.name }))} />
          <Select label="Nature" value={type} onChange={(e) => setType(e.target.value)} placeholder={t('common.allCountries').replace('pays', 'natures')} options={[{ value: 'A', label: t('calls.typeA') }, { value: 'B', label: t('calls.typeB') }]} />
        </div>
        <Async state={st} empty={t('calls.noOpen')}>
          {(list) => (
            <div className="grid c2">
              {list.map((c) => (
                <Reveal key={c.id} className="card">
                  <div className="row">
                    <Badge kind={c.type === 'A' ? 'info' : 'warn'}>{c.type === 'A' ? LEVEL[c.bureau_level] : 'Fonction'}</Badge>
                    <span className="soft small">{c.unit_name}</span>
                  </div>
                  <h3 style={{ fontSize: 26, marginTop: 12 }}>{c.title}</h3>
                  <p>{c.posts.map((p) => p.title).slice(0, 5).join(' · ')}</p>
                  <p className="soft small">{t('calls.closingOn')} {fmtDate(c.closes_at)}{c.study_fee > 0 ? ` · ${c.study_fee} ${c.currency}` : ''}</p>
                  <Btn to={`/appels/${c.id}`} small>{t('calls.details')}</Btn>
                </Reveal>
              ))}
            </div>
          )}
        </Async>
      </div>
    </section>
  );
}
