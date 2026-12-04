import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api.js';
import { Async, Badge, Btn, Money, Reveal, useAsync } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

export default function Countries() {
  const { t, i18n } = useTranslation();
  const st = useAsync(() => api.get('/public/countries'), []);
  const locale = i18n.resolvedLanguage === 'en' ? 'en-GB' : 'fr-FR';

  useSeo({
    title: "Les pays",
    description: "L'UJAM est présente dans plusieurs pays d'Afrique et Madagascar. Découvrez les pays membres, leur bureau national et les modalités d'adhésion.",
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Les pays' }]),
  });

  return (
    <section className="section">
      <div className="container">
        <h1>{t('countries.title')}</h1>
        <hr className="rule" />
        <p style={{ maxWidth: '70ch' }}>{t('countries.intro')}</p>
        <Async state={st}>
          {(list) => <>
            <h2 className="mt">{t('countries.open')}</h2>
            <div className="grid c3">
              {list.filter((c) => c.active).map((c) => (
                <Reveal key={c.id} className="card">
                  <h3 style={{ fontSize: 26 }}>{c.name}</h3>
                  <p>{c.members.toLocaleString(locale)} {t('countries.members')}</p>
                  {c.fee && (
                    <p className="soft">
                      {t('countries.fee')} <b><Money amount={c.fee.amount} currency={c.fee.currency} /></b>
                    </p>
                  )}
                  <div className="row">
                    <Btn to={`/pays/${c.iso2}`} kind="secondary" small>{t('countries.discover')}</Btn>
                    <Btn to={`/adherer?pays=${c.iso2}`} small>{t('countries.join')}</Btn>
                  </div>
                </Reveal>
              ))}
            </div>
            {!list.some((c) => c.active) && <p className="empty">{t('countries.noOpen')}</p>}
            <h2 className="mt">{t('countries.comingSoon')}</h2>
            <p className="soft">{list.filter((c) => !c.active).map((c) => c.name).join(' · ')}</p>
          </>}
        </Async>
      </div>
    </section>
  );
}
