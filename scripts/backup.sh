#!/usr/bin/env bash
# Sauvegarde de la base de production.
#   ./scripts/backup.sh              → backups/paps-AAAAMMJJ-HHMMSS.sql.gz
#   ./scripts/restore.sh <fichier>   → restauration
#
# Appelé automatiquement par deploy.sh avant chaque migration.
set -euo pipefail

cd "$(dirname "$0")/.."
mkdir -p backups

source_env() { grep -E "^$1=" .env.prod | cut -d= -f2- | tr -d '"'; }
USER_DB=$(source_env POSTGRES_USER)
NAME_DB=$(source_env POSTGRES_DB)
: "${NAME_DB:=paps}"

STAMP=$(date +%Y%m%d-%H%M%S)
FILE="backups/paps-${STAMP}.sql.gz"

docker exec paps-postgres pg_dump -U "$USER_DB" -d "$NAME_DB" --clean --if-exists \
  | gzip > "$FILE"

echo "  sauvegarde : $FILE ($(du -h "$FILE" | cut -f1))"

# On garde les 14 dernières : au-delà, c'est du disque immobilisé pour rien.
ls -1t backups/paps-*.sql.gz 2>/dev/null | tail -n +15 | xargs -r rm --
