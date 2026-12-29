#!/usr/bin/env bash
# Restauration d'une sauvegarde.
#   ./scripts/restore.sh backups/paps-20260903-120000.sql.gz
#
# ÉCRASE la base de production. Confirmation explicite exigée.
set -euo pipefail

cd "$(dirname "$0")/.."
FILE="${1:-}"

[ -n "$FILE" ] || { echo "Usage : $0 <fichier.sql.gz>"; ls -1t backups/*.sql.gz 2>/dev/null | head -5; exit 1; }
[ -f "$FILE" ] || { echo "Fichier introuvable : $FILE"; exit 1; }

source_env() { grep -E "^$1=" .env.prod | cut -d= -f2- | tr -d '"'; }
USER_DB=$(source_env POSTGRES_USER)
NAME_DB=$(source_env POSTGRES_DB)
: "${NAME_DB:=paps}"

echo "Cette opération ÉCRASE la base « $NAME_DB » avec le contenu de $FILE."
read -r -p "Taper RESTAURER pour confirmer : " answer
[ "$answer" = "RESTAURER" ] || { echo "Abandon."; exit 1; }

gunzip -c "$FILE" | docker exec -i paps-postgres psql -U "$USER_DB" -d "$NAME_DB"
echo "  restauration terminée"
