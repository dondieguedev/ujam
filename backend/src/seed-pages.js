/**
 * Seed des pages institutionnelles de l'UJAM
 * Basé strictement sur les Statuts UJAM-Bénin (adoptés le 10 octobre 2026)
 *
 * Usage : node src/seed-pages.js
 *
 * Idempotent : si une page avec le même slug existe déjà, elle est mise à jour.
 */

const PAGES = [

  /* ══════════════════════════════════════════════════════════════
     L'UJAM → Qui sommes-nous ?
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'l-ujam',
    title: "Qui sommes-nous ?",
    menu_group: null,
    sort: 1,
    body: `
<h1>Union des Jeunes d'Afrique et Madagascar (UJAM)</h1>
<p class="lead">
  <strong>Devise : Amour – Solidarité – Développement</strong>
</p>

<h2>Préambule</h2>
<p>
  Née pour rassembler la jeunesse africaine autour des problèmes du développement,
  l'<strong>Union des Jeunes d'Afrique et Madagascar</strong> (sigle <strong>UJAM</strong>)
  est une Association Internationale à caractère non gouvernemental, apolitique et
  sans aucune discrimination basée sur la race, le sexe, la religion, la nationalité
  ou l'ethnie.
</p>
<p>
  L'UJAM est régie par des valeurs de bonne conduite, de respect et de bonne volonté
  de ses membres. Les responsabilités au sein de l'organisation ne peuvent s'effectuer
  que par des nominations selon ces principes.
</p>

<h2>Notre mission</h2>
<p>
  Rassembler, mobiliser et accompagner la jeunesse africaine et malgache -
  du village au continent - pour qu'elle soit actrice du développement durable,
  de la bonne gouvernance et de l'épanouissement de l'Afrique.
</p>

<h2>Notre vision</h2>
<p>
  Une jeunesse africaine unie, engagée et responsable, construisant ensemble
  un continent prospère, solidaire et juste pour les générations présentes et futures.
</p>

<h2>Nos objectifs (Article 2 des Statuts)</h2>
<ol>
  <li>Rassembler la jeunesse africaine autour des questions du développement et de la bonne gouvernance.</li>
  <li>Faire des plaidoyers et des lobbying auprès des autorités à divers niveaux sur les questions du développement et de l'épanouissement de la jeunesse africaine.</li>
  <li>Mener les activités pour l'épanouissement de la jeunesse africaine.</li>
  <li>Rassembler la jeunesse africaine sur les questions environnementales et le changement climatique pour une justice climatique réelle.</li>
  <li>Promouvoir les systèmes d'agricultures résilientes, des cultures adaptées, de l'entrepreneuriat, l'innovation et l'invention.</li>
  <li>Promouvoir la transformation et l'utilisation des engrais biologiques pour une alimentation bio.</li>
  <li>Assister et promouvoir la fraternité entre ses membres.</li>
  <li>Mener les actions sociales.</li>
  <li>Renforcer l'amitié et l'unité à travers les activités socioculturelles, sportives et de loisirs.</li>
</ol>

<h2>Domaine d'intervention</h2>
<p>
  Pour atteindre ses objectifs, l'UJAM intervient dans <strong>tous les domaines et secteurs</strong> :
  développement rural, agriculture, environnement, entrepreneuriat, gouvernance,
  culture, sport, loisirs et actions sociales.
</p>

<h2>Siège</h2>
<p>
  Le siège social de l'UJAM est fixé en République du Bénin, dans le Département de l'Ouémé,
  Commune d'Adjohoun, Arrondissement d'Adjohoun Centre, Quartier Allanzounmè,
  Carré N° ADJ/ALL/Z1/152, Maison AFFODEOU Félix, Rue Protestante.
</p>
<p>
  <strong>Tél :</strong> +229 01 41 61 32 15 / +229 01 96 89 77 62<br>
  <strong>Email :</strong> ujambénin@gmail.com
</p>
`.trim(),
  },

  /* ══════════════════════════════════════════════════════════════
     L'UJAM → Statuts
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'statuts',
    title: 'Statuts',
    menu_group: null,
    sort: 2,
    body: `
<h1>Statuts de l'UJAM</h1>
<p><em>Lus, délibérés et adoptés le 10 Octobre 2026 en Assemblée Constitutive.</em></p>

<hr>

<h2>TITRE I – DISPOSITIONS GÉNÉRALES</h2>

<h3>Chapitre I : Création – But – Domaine – Logo – Durée – Siège</h3>

<h4>Article 1 : Création</h4>
<p>
  Il est créé en République du Bénin une Association régie par la loi N°2005-19 du 22 Juillet 2025
  relative aux associations et aux fondations en République du Bénin et le décret N°2025-575
  du 24 Septembre 2025 portant mise en place du Registre des Associations et Fondations.
  Elle est à but non lucratif, apolitique et ne fait aucune discrimination basée sur la race,
  le sexe, la religion, la nationalité et l'ethnie.
</p>
<p>
  Elle est dénommée <strong>Union des Jeunes d'Afrique et Madagascar du Bénin</strong>
  en sigle <strong>UJAM-Bénin</strong>. L'UJAM-Bénin est membre de l'association Internationale
  <strong>Union des Jeunes d'Afrique et Madagascar (UJAM)</strong>.
</p>

<h4>Article 2 : But</h4>
<p>L'UJAM s'interdit toutes actions politiques et s'assigne les objectifs suivants :</p>
<ol>
  <li>Rassembler la jeunesse africaine autour des questions du développement et de la bonne gouvernance.</li>
  <li>Faire des plaidoyers et des lobbying auprès des autorités à divers niveaux sur les questions du développement et de l'épanouissement de la jeunesse africaine.</li>
  <li>Mener les activités pour l'épanouissement de la jeunesse africaine.</li>
  <li>Rassembler la jeunesse africaine sur les questions environnementales et le changement climatique pour une justice climatique réelle.</li>
  <li>Promouvoir les systèmes d'agricultures résilientes, des cultures adaptées, de l'entrepreneuriat, l'innovation et l'invention.</li>
  <li>Promouvoir la transformation et l'utilisation des engrais biologiques pour une alimentation bio.</li>
  <li>Assister et promouvoir la fraternité entre ses membres.</li>
  <li>Mener les actions sociales.</li>
  <li>Renforcer l'amitié et l'unité à travers les activités socioculturelles, sportives et de loisirs.</li>
</ol>

<h4>Article 3 : Domaine d'Intervention</h4>
<p>Pour atteindre ses objectifs, l'UJAM intervient dans tous les domaines et secteurs.</p>

<h4>Article 4 : Logo</h4>
<p>
  Le logo de l'UJAM est composé de la carte géographique d'Afrique colorée en bleu turquoise
  (pureté et fluidité des Africains), entouré de l'inscription «&nbsp;Union Jeunes d'Afrique
  et Madagascar&nbsp;» en jaune (joie, bonne humeur et idéalisme), avec au centre une main noire
  et une main blanche qui se tiennent (solidarité de toutes les peaux du continent africain)
  et le sigle <strong>UJAM</strong>.
</p>

<h4>Article 5 : Durée</h4>
<p>La durée de vie de l'UJAM est illimitée. Elle jouit d'une personnalité morale et d'une autonomie financière et organisationnelle.</p>

<h4>Article 6 : Siège</h4>
<p>
  Le siège social est fixé en République du Bénin, Département de l'Ouémé, Commune d'Adjohoun,
  Arrondissement d'Adjohoun Centre, Quartier Allanzounmè, Carré N° ADJ/ALL/Z1/152,
  Maison AFFODEOU Félix, Rue Protestante.
</p>

<hr>

<h3>Chapitre II : Composition – Principe d'Adhésion</h3>

<h4>Article 7 : Composition</h4>
<ul>
  <li><strong>Membres d'honneur :</strong> personnes désignées par les Bureaux Nationaux pour services importants rendus à l'organisation.</li>
  <li><strong>Membres Ressources :</strong> anciens membres des Bureaux de Coordination et National versant leurs cotisations trimestrielles.</li>
  <li><strong>Membres actifs :</strong> personnes de 20 à 50 ans participant régulièrement aux activités et payant leurs cotisations trimestrielles.</li>
</ul>

<h4>Article 8 : Principe d'Adhésion</h4>
<ol>
  <li>Toute africaine ou tout africain vivant sur ou hors du continent peut être membre de l'UJAM.</li>
  <li>Le candidat doit remplir le formulaire et payer ses droits d'adhésion afin de faciliter l'établissement de sa carte membre.</li>
  <li>Les frais d'adhésion sont fixés selon chaque pays membre.</li>
</ol>

<hr>

<h2>TITRE 2 – ORGANISATION – INSTITUTION</h2>

<h3>Chapitre I : Organisation</h3>

<h4>Article 09 : Organes</h4>
<p>L'UJAM est dotée des organes suivants :</p>
<div class="grid c3" style="gap:1.5rem;margin:1rem 0">
  <div style="background:var(--ujam-surface);border-radius:12px;padding:1.2rem">
    <strong style="color:var(--ujam-or)">Plan International</strong>
    <ul><li>Assemblée Générale (AG)</li><li>Conférence des Présidents UJAM (CP)</li><li>Bureau de Coordination (BC)</li></ul>
  </div>
  <div style="background:var(--ujam-surface);border-radius:12px;padding:1.2rem">
    <strong style="color:var(--ujam-or)">Plan National</strong>
    <ul><li>Conseil National (CN)</li><li>Conférence des Gouverneurs (CG)</li><li>Bureau National (BN)</li></ul>
  </div>
  <div style="background:var(--ujam-surface);border-radius:12px;padding:1.2rem">
    <strong style="color:var(--ujam-or)">Plan Communal &amp; Territorial</strong>
    <ul><li>Assemblée Communale (AC)</li><li>Conférence des Ambassadeurs (CA)</li><li>Bureau Communal (BCom)</li><li>Bureau Territorial (BT)</li></ul>
  </div>
</div>

<hr>

<h2>TITRE 3 – RESSOURCES</h2>

<h4>Article 58 : Ressources</h4>
<p>Les ressources de l'UJAM proviennent :</p>
<ul>
  <li>Des cotisations des pays membres</li>
  <li>Des contributions et souscriptions diverses</li>
  <li>Des subventions diverses</li>
  <li>Des intérêts et revenus des biens lui appartenant</li>
  <li>Des dons, legs et toutes autres ressources autorisées par les textes légaux</li>
</ul>

<h4>Article 59 : Cotisations Trimestrielles</h4>
<ol>
  <li>Chaque pays fixe sa cotisation trimestrielle au Conseil National.</li>
  <li>Tout membre doit payer ses cotisations trimestrielles au sein de son Bureau Territorial ou d'Arrondissement.</li>
</ol>

<hr>

<h2>TITRE 4 – DISPOSITIONS DIVERSES</h2>

<h4>Article 60 : Modifications des Statuts</h4>
<p>
  Les présents statuts ne peuvent être modifiés que par une réunion de l'AG à la majorité des
  deux tiers (2/3) des membres présents, annoncée au moins un mois avant l'AG.
</p>

<h4>Article 61 : De la Dissolution</h4>
<p>
  La dissolution de l'UJAM ne peut être prononcée que par les deux tiers (2/3) des membres
  présents à l'AG. Elle peut être volontaire ou sur décision de la justice.
</p>

<p style="text-align:center;margin-top:2rem;font-style:italic">
  Lus, délibérés et adoptés le <strong>10 Octobre 2026</strong><br>
  Secrétaire Nationale : <strong>TAMADAHO Emilienne</strong> &nbsp;|&nbsp;
  Président UJAM-Bénin : <strong>Samir AMADJI</strong>
</p>
`.trim(),
  },

  /* ══════════════════════════════════════════════════════════════
     Nos priorités
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'priorites',
    title: 'Nos priorités',
    menu_group: null,
    sort: 3,
    body: `
<h1>Nos priorités</h1>
<p>
  L'UJAM concentre son action sur neuf domaines prioritaires définis dans ses statuts,
  portés par et pour la jeunesse africaine et malgache.
</p>

<div class="grid c3" style="gap:1.5rem;margin:2rem 0">

  <div style="background:var(--ujam-surface);border-radius:12px;padding:1.5rem;border-top:4px solid var(--ujam-or)">
    <h3 style="margin-top:0">🌍 Développement &amp; Gouvernance</h3>
    <p>Rassembler la jeunesse autour des enjeux de développement et de bonne gouvernance, et mener des plaidoyers auprès des autorités locales, nationales et internationales.</p>
  </div>

  <div style="background:var(--ujam-surface);border-radius:12px;padding:1.5rem;border-top:4px solid var(--ujam-or)">
    <h3 style="margin-top:0">🌱 Justice Climatique</h3>
    <p>Mobiliser la jeunesse africaine face aux défis environnementaux et au changement climatique pour une justice climatique réelle et durable.</p>
  </div>

  <div style="background:var(--ujam-surface);border-radius:12px;padding:1.5rem;border-top:4px solid var(--ujam-or)">
    <h3 style="margin-top:0">🌾 Agriculture &amp; Alimentation</h3>
    <p>Promouvoir les systèmes d'agricultures résilientes, les cultures adaptées et l'utilisation des engrais biologiques pour une alimentation saine et locale.</p>
  </div>

  <div style="background:var(--ujam-surface);border-radius:12px;padding:1.5rem;border-top:4px solid var(--ujam-or)">
    <h3 style="margin-top:0">💡 Innovation &amp; Entrepreneuriat</h3>
    <p>Encourager l'entrepreneuriat, l'innovation et l'invention chez les jeunes africains comme leviers de développement endogène.</p>
  </div>

  <div style="background:var(--ujam-surface);border-radius:12px;padding:1.5rem;border-top:4px solid var(--ujam-or)">
    <h3 style="margin-top:0">🤝 Actions Sociales &amp; Fraternité</h3>
    <p>Mener des actions sociales concrètes et assister les membres, en renforçant la solidarité et la fraternité au sein du mouvement.</p>
  </div>

  <div style="background:var(--ujam-surface);border-radius:12px;padding:1.5rem;border-top:4px solid var(--ujam-or)">
    <h3 style="margin-top:0">🎭 Culture, Sport &amp; Loisirs</h3>
    <p>Renforcer l'amitié et l'unité à travers des activités socioculturelles, sportives et de loisirs qui rapprochent les jeunes du continent.</p>
  </div>

</div>
`.trim(),
  },

  /* ══════════════════════════════════════════════════════════════
     Leadership → Biographie
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'leadership-biographie',
    title: 'Biographie',
    menu_group: 'Le Leadership',
    sort: 10,
    body: `
<h1>Biographie du Leadership UJAM</h1>
<p style="font-style:italic;color:var(--muted)">
  Cette page sera complétée avec la biographie officielle du Leadership UJAM.
</p>
`.trim(),
  },

  /* ══════════════════════════════════════════════════════════════
     Leadership → Rôle et attributions
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'leadership-role',
    title: 'Rôle et attributions',
    menu_group: 'Le Leadership',
    sort: 11,
    body: `
<h1>Rôle et attributions du Leadership UJAM</h1>
<p><em>(Article 23 des Statuts UJAM)</em></p>

<h2>Leadership UJAM</h2>
<ol>
  <li>Premier responsable de l'Association en espace général. Il préside les réunions (AG, CP et BC) et veille à leur bon déroulement.</li>
  <li>Coordonne et contrôle les diverses activités de l'Organisation. Il ordonne avec le trésorier le budget et les virements pour la réalisation des activités.</li>
  <li>Membre du Bureau de Coordination passé, élu à la Conférence des Présidents UJAM à la majorité des voix. Il nomme les Présidents UJAM et les autres membres du Bureau de Coordination.</li>
</ol>

<h2>Vice Leader UJAM (VL)</h2>
<ol>
  <li>Responsable des projets et Institutions UJAM en espace général. Il effectue la mise à jour et l'enregistrement des projets. Il est le responsable des relations extérieures de l'UJAM.</li>
  <li>Assiste le Leadership UJAM et le remplace en cas d'absence.</li>
</ol>

<h2>Secrétaire Général (SG)</h2>
<ol>
  <li>Premier responsable et dépositaire légal des archives au secrétariat de l'Association. Il convoque les réunions sous l'ordre du Leadership.</li>
  <li>Responsable de l'application des textes. Il élabore le plan d'action soumis à l'amendement de la Conférence des Présidents et produit le rapport narratif annuel.</li>
  <li>Porte-parole du Bureau de Coordination.</li>
  <li>Chargé du programme du Bureau de Coordination. Il assiste le SGA et le remplace en cas d'absence.</li>
</ol>

<h2>Secrétaire Général Adjoint (SGA)</h2>
<ol>
  <li>Responsable de l'application des plans d'action et de l'organisation des biens matériels de l'Association. Il élabore le planning trimestriel.</li>
  <li>Responsable du partenariat, du sponsoring, de la propagande et du marketing de l'Organisation.</li>
</ol>

<h2>Trésorier Général (TG)</h2>
<ol>
  <li>Gère les fonds de l'Association. Il ne doit sortir de l'argent qu'en échange d'un bon de sortir validé par le Leadership UJAM.</li>
  <li>Tient la comptabilité, assure le recouvrement des cotisations et prépare l'avant-projet du budget.</li>
  <li>Présente le bilan financier à chaque Assemblée Générale Ordinaire.</li>
</ol>
`.trim(),
  },

  /* ══════════════════════════════════════════════════════════════
     Leadership → Serment
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'leadership-serment',
    title: 'Serment',
    menu_group: 'Le Leadership',
    sort: 12,
    body: `
<h1>Serment du Leadership UJAM</h1>
<p style="font-style:italic;color:var(--muted)">
  Cette page sera complétée avec le serment officiel prononcé par le Leadership lors de son installation.
</p>
`.trim(),
  },

  /* ══════════════════════════════════════════════════════════════
     Leadership → Les phrases fortes
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'leadership-phrases',
    title: 'Les phrases fortes',
    menu_group: 'Le Leadership',
    sort: 13,
    body: `
<h1>Les phrases fortes du Leadership UJAM</h1>
<p style="font-style:italic;color:var(--muted)">
  Cette page sera complétée avec les citations et messages forts du Leadership UJAM.
</p>
`.trim(),
  },

  /* ══════════════════════════════════════════════════════════════
     Footer → Conditions d'utilisation
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'conditions',
    title: "Conditions d'utilisation",
    menu_group: 'Informations légales',
    sort: 20,
    body: `
<h1>Conditions d'utilisation</h1>
<p><em>Dernière mise à jour : Décembre 2026</em></p>

<h2>1. Objet</h2>
<p>
  Les présentes conditions régissent l'utilisation du site web et de la plateforme numérique
  de l'<strong>Union des Jeunes d'Afrique et Madagascar (UJAM)</strong>, accessible à l'adresse
  <a href="https://ujam.vercel.app">ujam.vercel.app</a>.
</p>

<h2>2. Accès à la plateforme</h2>
<p>
  La plateforme permet aux membres et candidats à l'adhésion de s'inscrire, payer leurs droits
  d'adhésion, consulter les appels à candidature et accéder aux informations institutionnelles
  de l'UJAM.
</p>
<p>
  L'accès est réservé aux personnes de <strong>20 à 50 ans</strong>, africaines ou d'origine
  africaine, résidant sur ou hors du continent africain (Article 7 &amp; 8 des Statuts UJAM).
</p>

<h2>3. Création de compte</h2>
<p>
  En créant un compte, vous vous engagez à fournir des informations exactes et complètes.
  Toute inscription frauduleuse entraîne la suppression immédiate du compte et peut faire
  l'objet de poursuites conformément aux lois en vigueur.
</p>

<h2>4. Cotisations et paiements</h2>
<p>
  Les droits d'adhésion sont fixés par chaque bureau national conformément à l'Article 59
  des Statuts. Tout paiement effectué est définitif sauf décision contraire du bureau compétent.
</p>

<h2>5. Utilisation acceptable</h2>
<p>Il est interdit d'utiliser la plateforme pour :</p>
<ul>
  <li>Diffuser des contenus contraires aux valeurs de l'UJAM (Amour – Solidarité – Développement)</li>
  <li>Mener des actions à caractère politique ou partisan</li>
  <li>Porter atteinte à l'honneur de membres ou de l'institution</li>
  <li>Tenter de contourner les mesures de sécurité</li>
</ul>

<h2>6. Responsabilité</h2>
<p>
  L'UJAM s'efforce d'assurer la disponibilité et la sécurité de la plateforme mais ne peut
  garantir une disponibilité permanente. En cas d'interruption, les utilisateurs en seront
  informés dans les meilleurs délais.
</p>

<h2>7. Modification des conditions</h2>
<p>
  L'UJAM se réserve le droit de modifier les présentes conditions à tout moment.
  Les utilisateurs seront notifiés de toute modification substantielle.
</p>

<h2>8. Contact</h2>
<p>
  Pour toute question : <a href="mailto:ujambénin@gmail.com">ujambénin@gmail.com</a><br>
  Tél : +229 01 41 61 32 15
</p>
`.trim(),
  },

  /* ══════════════════════════════════════════════════════════════
     Footer → Politique de confidentialité
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'confidentialite',
    title: 'Politique de confidentialité',
    menu_group: 'Informations légales',
    sort: 21,
    body: `
<h1>Politique de confidentialité</h1>
<p><em>Dernière mise à jour : Décembre 2026</em></p>

<h2>1. Responsable du traitement</h2>
<p>
  <strong>Union des Jeunes d'Afrique et Madagascar du Bénin (UJAM-Bénin)</strong><br>
  Carré N° ADJ/ALL/Z1/152, Maison AFFODEOU Félix, Rue Protestante, Adjohoun, Bénin<br>
  Email : ujambénin@gmail.com
</p>

<h2>2. Données collectées</h2>
<p>Lors de l'adhésion et de l'utilisation de la plateforme, nous collectons :</p>
<ul>
  <li>Informations d'identité : nom, prénom, date de naissance, nationalité, sexe</li>
  <li>Coordonnées : adresse email, numéro de téléphone</li>
  <li>Informations géographiques : pays et territoire de rattachement</li>
  <li>Documents d'identité (chiffrés et stockés de manière sécurisée)</li>
  <li>Données de paiement (références de transaction uniquement, pas de données bancaires complètes)</li>
</ul>

<h2>3. Finalités du traitement</h2>
<p>Vos données sont utilisées pour :</p>
<ul>
  <li>Gérer votre adhésion et votre numéro de membre UJAM</li>
  <li>Traiter vos paiements et générer vos reçus</li>
  <li>Vous informer des activités, appels à candidature et décisions de l'UJAM</li>
  <li>Assurer la sécurité et le bon fonctionnement de la plateforme</li>
</ul>

<h2>4. Conservation des données</h2>
<p>
  Vos données sont conservées pendant toute la durée de votre adhésion active et
  jusqu'à 5 ans après la fin de votre adhésion pour des raisons légales et administratives.
</p>

<h2>5. Partage des données</h2>
<p>
  Vos données ne sont jamais vendues à des tiers. Elles peuvent être partagées avec
  les bureaux nationaux et communaux de l'UJAM dans le cadre de la gestion de votre adhésion.
</p>

<h2>6. Sécurité</h2>
<p>
  Les documents sensibles (pièces d'identité) sont chiffrés au repos.
  Les connexions utilisent le protocole HTTPS. L'accès aux données est limité
  aux personnes habilitées selon leur rôle dans l'organisation.
</p>

<h2>7. Vos droits</h2>
<p>Vous disposez des droits d'accès, de rectification, d'effacement et de portabilité de vos données. Pour exercer ces droits, contactez-nous à :</p>
<p><a href="mailto:ujambénin@gmail.com">ujambénin@gmail.com</a></p>

<h2>8. Cookies</h2>
<p>
  La plateforme utilise uniquement des cookies de session nécessaires au fonctionnement.
  Aucun cookie publicitaire ou de tracking n'est utilisé.
</p>
`.trim(),
  },

  /* ══════════════════════════════════════════════════════════════
     Footer → Mentions légales
  ══════════════════════════════════════════════════════════════ */
  {
    slug: 'mentions-legales',
    title: 'Mentions légales',
    menu_group: 'Informations légales',
    sort: 22,
    body: `
<h1>Mentions légales</h1>

<h2>Éditeur du site</h2>
<table style="width:100%;border-collapse:collapse">
  <tr><td style="padding:.5rem;font-weight:bold;width:40%">Dénomination</td><td>Union des Jeunes d'Afrique et Madagascar du Bénin (UJAM-Bénin)</td></tr>
  <tr style="background:var(--ujam-surface)"><td style="padding:.5rem;font-weight:bold">Nature juridique</td><td>Association à but non lucratif, apolitique et non gouvernementale</td></tr>
  <tr><td style="padding:.5rem;font-weight:bold">Siège social</td><td>Carré N° ADJ/ALL/Z1/152, Maison AFFODEOU Félix, Rue Protestante, Adjohoun Centre, Département de l'Ouémé, République du Bénin</td></tr>
  <tr style="background:var(--ujam-surface)"><td style="padding:.5rem;font-weight:bold">Téléphone</td><td>+229 01 41 61 32 15 / +229 01 96 89 77 62</td></tr>
  <tr><td style="padding:.5rem;font-weight:bold">Email</td><td><a href="mailto:ujambénin@gmail.com">ujambénin@gmail.com</a></td></tr>
  <tr style="background:var(--ujam-surface)"><td style="padding:.5rem;font-weight:bold">Président</td><td>Samir AMADJI</td></tr>
  <tr><td style="padding:.5rem;font-weight:bold">Secrétaire Nationale</td><td>TAMADAHO Emilienne</td></tr>
  <tr style="background:var(--ujam-surface)"><td style="padding:.5rem;font-weight:bold">Statuts adoptés le</td><td>10 Octobre 2026</td></tr>
</table>

<h2>Hébergement</h2>
<table style="width:100%;border-collapse:collapse">
  <tr><td style="padding:.5rem;font-weight:bold;width:40%">Hébergeur backend</td><td>alwaysdata SAS – 91 rue du Faubourg Saint-Honoré, 75008 Paris, France – <a href="https://www.alwaysdata.com">www.alwaysdata.com</a></td></tr>
  <tr style="background:var(--ujam-surface)"><td style="padding:.5rem;font-weight:bold">Hébergeur frontend</td><td>Vercel Inc. – 440 N Barranca Ave #4133, Covina, CA 91723, USA – <a href="https://vercel.com">vercel.com</a></td></tr>
</table>

<h2>Propriété intellectuelle</h2>
<p>
  Le contenu de ce site (textes, logo, images) est la propriété exclusive de l'UJAM.
  Toute reproduction, même partielle, est soumise à autorisation préalable.
</p>

<h2>Responsabilité</h2>
<p>
  L'UJAM s'efforce d'assurer l'exactitude des informations publiées sur ce site.
  Toutefois, elle ne saurait être tenue responsable des erreurs ou omissions.
</p>
`.trim(),
  },
];

/* ══════════════════════════════════════════════════════════════
   Script principal
══════════════════════════════════════════════════════════════ */
if (process.argv[1]?.endsWith('seed-pages.js')) {
  const { createContext } = await import('./app.js');
  const { registerAll } = await import('./modules.js');

  const ctx = await createContext();
  await registerAll(ctx);

  let created = 0, updated = 0;

  for (const p of PAGES) {
    const existing = await ctx.db.one('SELECT id FROM pages WHERE slug = $1', [p.slug]);
    if (existing) {
      await ctx.db.query(
        'UPDATE pages SET title=$2, body=$3, menu_group=$4, sort=$5, hidden=0, is_system=1, updated_at=NOW() WHERE slug=$1',
        [p.slug, p.title, p.body, p.menu_group ?? null, p.sort]
      );
      updated++;
      console.log(`  ✏️  Mise à jour : ${p.slug}`);
    } else {
      await ctx.db.query(
        'INSERT INTO pages(slug, title, body, menu_group, sort, hidden, is_system) VALUES ($1,$2,$3,$4,$5,0,1)',
        [p.slug, p.title, p.body, p.menu_group ?? null, p.sort]
      );
      created++;
      console.log(`  ✅ Créée : ${p.slug}`);
    }
  }

  console.log(`\nTerminé : ${created} créée(s), ${updated} mise(s) à jour.`);
  await ctx.db.close();
}
