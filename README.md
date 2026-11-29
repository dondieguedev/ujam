# UJAM — Plateforme numérique officielle (version 2.0)

Site institutionnel multi-pays, gestion des membres, des bureaux dirigeants, des adhésions, des paiements et des appels à candidature. Conforme au cahier des charges v2.0 et à la charte graphique v1.1.

```
backend/    API Node.js (Express) + PostgreSQL · services, routes, migrations, tests
frontend/   Application web React (Vite), responsive, installable (PWA), thèmes clair et sombre
e2e/        Recette dans un vrai navigateur (Playwright) : parcours, mobile/tablette/ordinateur, accessibilité
scripts/    Sauvegarde
```

## Les six phases livrées

| Phase | Contenu |
|---|---|
| 1 Fondations | Pays d'Afrique préchargés ; départements, communes, arrondissements (codes, import CSV) ; comptes et numéro UJAM `UJAM-BJ-LIT-COT-03-000457` ; connexion sans mot de passe (code par e-mail ou WhatsApp, Google, Passkey) ; rôles et règle N+1 → N avec plafond de délégation ; vérification renforcée ; journal d'audit inaltérable et chaîné |
| 2 Adhésion et paiement | Adhésion en étapes (saisie sauvegardée) ; montant par défaut + montant par pays ; lien de paiement unique avec code envoyé à part ; FedaPay (webhook vérifié + relecture du statut côté serveur) ; paiement hors ligne avec preuve validée par le trésorier ; reçus et carte de membre PDF ; relances J+1/J+3/J+7 |
| 3 Gouvernance | Bureaux (Leadership 5 ans, coordination 7/5 ans, national 11/4 ans, départemental, communal 9/3 ans, territorial) ; contrôle de taille et de mandats (une seule reconduction) ; coordination réservée aux présidents nationaux ; dérogation du root motivée et tracée ; alertes 90/30/7 jours ; appels de bureau (type A) lancés pour un ou plusieurs territoires, ou tous les pays |
| 4 Site public | Pays, héros par pays (diaporama avec pause), actualités par rubrique, pages institutionnelles éditables, pages masquables, institutions, formulaire de contact, circuit rédacteur → publication |
| 5 Administration | Tableaux de bord par périmètre, configuration dynamique historisée avec retour arrière, espace root, boîte d'envoi, exports CSV, matrice pays × prestataires |
| 6 Candidatures de fonction | Appels hors bureau (type B) : frais d'étude, commission, notes, liste d'attente, acceptation → compte créé → confirmation → activation, délai de confirmation |

## Démarrage rapide (développement, sans Docker)

```bash
cd backend && npm install && cd ../frontend && npm install && npm run build && cd ..
cd backend
ROOT_EMAIL=vous@exemple.org npm run seed:demo      # base embarquée + jeu de démonstration (Bénin, Togo, bureaux, appels, articles)
ROOT_EMAIL=vous@exemple.org npm start               # http://localhost:3000
```

Sans SMTP ni Convessa, les e-mails et messages WhatsApp s'affichent dans la console du serveur (mode « console ») : c'est là que vous lirez les codes de connexion. Le paiement simulé est activé hors production. Pour le développement de l'interface : `npm run dev` dans `frontend/` (port 5173, proxy vers l'API).

## Mise en production (Docker + HTTPS automatique)

1. `cp backend/.env.example backend/.env` et renseignez-le (secrets : `openssl rand -hex 32`).
2. Créez `.env` à la racine : `DOMAIN=ujam.example.org` et `DB_PASSWORD=...`.
3. `docker compose up -d --build` — PostgreSQL, l'application et Caddy (certificat HTTPS gratuit).
4. Sauvegardes : planifiez `scripts/backup.sh` (cron) et copiez-les hors du serveur. **Conservez le `.env`** : sans `FILE_ENCRYPTION_KEY`, les pièces chiffrées sont illisibles.

## Services externes à configurer

| Service | Où | Détail |
|---|---|---|
| E-mail (Gmail) | `SMTP_USER`, `SMTP_PASS` | Activer la validation en deux étapes puis créer un « mot de passe d'application » (16 caractères). Limite d'environ 500 e-mails par jour sur un compte gratuit |
| WhatsApp (Convessa) | `CONVESSA_API_URL`, `CONVESSA_API_KEY` | Connectez un **numéro dédié** (jamais un numéro personnel) : l'envoi passe par une session et non par l'API officielle, avec un risque de restriction. Les diffusions de masse ne se font jamais par WhatsApp (e-mail et espace membre uniquement) |
| Google | `GOOGLE_CLIENT_ID` | Console Google Cloud → identifiants → ID client OAuth « Application Web », origine autorisée = `APP_URL` |
| FedaPay | `FEDAPAY_*` | Webhook à déclarer dans le tableau de bord FedaPay : `https://VOTRE-DOMAINE/api/webhooks/fedapay`, événements `transaction.*`. Commencer en `sandbox` |
| Passkeys | `WEBAUTHN_RP_ID` | Nom de domaine exact du site |

## Premier démarrage : ordre des opérations

1. Connectez-vous avec `ROOT_EMAIL` (code reçu par e-mail) → *Administration*.
2. **Territoires** : créez ou importez (CSV) départements, communes, arrondissements du pays pilote.
3. **Pays et paiement** : définissez les droits d'adhésion, les instructions de paiement hors ligne si besoin, puis *Ouvrir ce pays*. Un pays ne s'ouvre que si le montant, un moyen de paiement et ses territoires existent.
4. **Rôles** : désignez le Leadership (root), qui désigne les administrateurs nationaux, etc. (règle N+1 → N).
5. **Configuration** : ajustez durées de mandat, tailles de bureaux, âge, relances, textes… Tout est paramétrable sans développement.
6. **Contenus** : visuels d'ouverture, pages (statuts, priorités, mentions légales), premières actualités.

## Tests

```bash
cd backend && npm test        # 54 tests : droits, paiements, mandats, appels, CMS, statistiques
cd e2e && ./run.sh smoke.py   # pages publiques ; ./run.sh flows.py : adhésion, espace membre, administration
```

## Ce qui n'est pas vérifié ici (à contrôler lors de votre recette)

- **Services réels** : Gmail, Convessa, Google, FedaPay et PostgreSQL de production n'étaient pas joignables depuis l'environnement de développement. Les intégrations sont testées avec des simulateurs ; le FedaPay réel doit être essayé en `sandbox` avant la production.
- **Passkeys** : le code est écrit selon la norme WebAuthn mais n'a pas été essayé avec un vrai appareil.
- **Docker** : fichiers fournis mais non exécutés ici.
- **Couverture de paiement** : seuls le Bénin, la Côte d'Ivoire, le Togo, le Sénégal et le Niger sont reliés à FedaPay ; ailleurs, le paiement hors ligne contrôlé s'applique tant qu'un second prestataire n'est pas ajouté (l'architecture le prévoit : un fichier à écrire dans `backend/src/providers/`).
- Redis n'est pas utilisé : limitations, codes et file d'envoi reposent sur PostgreSQL, suffisant pour ce volume.

## Hypothèses retenues (à confirmer, voir section 28 du cahier des charges)

Toutes sont des paramètres modifiables depuis *Configuration* : âge de 15 à 35 ans ; droits d'adhésion uniques ; Leadership renouvelable une seule fois ; bureau communal renouvelable sans limite ; frais d'étude non remboursables ; délai de confirmation de 7 jours ; un seul rattachement territorial par membre ; numéros UJAM immuables.
