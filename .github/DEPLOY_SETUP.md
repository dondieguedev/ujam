# Configuration du déploiement CI/CD

## Principe

À chaque push sur `main` touchant `backend/`, GitHub Actions :
1. installe les dépendances Node sur le runner (pas sur le serveur),
2. synchronise `backend/` + `node_modules/` vers le serveur via rsync/SSH,
3. redémarre le site via l'API alwaysdata.

Le serveur n'a donc **jamais besoin** de faire `npm install`.

---

## Secrets GitHub à créer

Dans **Settings → Secrets and variables → Actions** de ton dépôt GitHub,
ajoute ces quatre secrets :

| Secret | Valeur |
|--------|--------|
| `SSH_PRIVATE_KEY` | Clé privée SSH (voir ci-dessous) |
| `ALWAYSDATA_API_KEY` | Token API alwaysdata (voir ci-dessous) |
| `ALWAYSDATA_ACCOUNT` | Nom du compte : `api-ujam` |
| `ALWAYSDATA_SITE_ID` | ID numérique du site (voir ci-dessous) |

---

## 1. Clé SSH

### Générer la paire de clés (sur ta machine locale)
```bash
ssh-keygen -t ed25519 -C "github-deploy-ujam" -f ~/.ssh/ujam_deploy -N ""
```

### Autoriser la clé publique sur alwaysdata
Dans **Accès distant → SSH** du panel alwaysdata :
- Clique sur l'icône clé (🔑) de l'utilisateur `api-ujam`
- Colle le contenu de `~/.ssh/ujam_deploy.pub`

### Ajouter la clé privée dans GitHub
Copie le contenu de `~/.ssh/ujam_deploy` (clé privée, commence par `-----BEGIN OPENSSH PRIVATE KEY-----`)
et colle-le dans le secret `SSH_PRIVATE_KEY`.

---

## 2. Token API alwaysdata

Dans le panel alwaysdata :
- Menu en haut à droite → **Mon compte** → **Profil**
- Section **API** → **Générer un token**
- Copie le token dans le secret `ALWAYSDATA_API_KEY`

---

## 3. ID du site

L'ID est visible dans l'URL quand tu ouvres la configuration du site :
```
https://admin.alwaysdata.com/site/1112914/
                                  ^^^^^^^
                             c'est ce nombre
```
Mets `1112914` dans le secret `ALWAYSDATA_SITE_ID`.

---

## Variables d'environnement (.env)

Le fichier `.env` n'est **jamais** envoyé par le pipeline (exclu du rsync).
Il doit exister manuellement sur le serveur :

```bash
ssh api-ujam@ssh-api-ujam.alwaysdata.net
cp /home/api-ujam/www/backend/.env.example /home/api-ujam/www/backend/.env
nano /home/api-ujam/www/backend/.env   # remplir les vraies valeurs
```

---

## Vérification manuelle

Pour tester le redémarrage sans faire un push :
```bash
curl -sf -X POST \
  -u "TON_TOKEN account=api-ujam:" \
  "https://api.alwaysdata.com/v1/site/1112914/restart/"
```
