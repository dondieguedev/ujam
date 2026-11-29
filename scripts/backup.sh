#!/bin/bash
# Sauvegarde quotidienne : base PostgreSQL + fichiers chiffrés. À planifier avec cron, puis copier hors du serveur.
set -e
DEST="${1:-./sauvegardes}"; STAMP=$(date +%Y%m%d-%H%M)
mkdir -p "$DEST"
docker compose exec -T db pg_dump -U ujam ujam | gzip > "$DEST/base-$STAMP.sql.gz"
docker compose run --rm --no-deps -v "$(cd "$DEST" && pwd):/backup" app sh -c "tar czf /backup/fichiers-$STAMP.tar.gz -C /data uploads"
find "$DEST" -type f -mtime +30 -delete
echo "Sauvegarde terminée : $DEST ($STAMP). Conservez aussi votre fichier .env (SESSION_SECRET et FILE_ENCRYPTION_KEY) : sans la clé de chiffrement, les pièces sauvegardées sont illisibles."
