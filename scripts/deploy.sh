#!/usr/bin/env bash
# Déploiement de PAP's en production, en une commande.
#
#   ./scripts/deploy.sh            build + démarre + vérifie
#   ./scripts/deploy.sh --no-build réutilise l'image déjà construite
#
# Le script s'arrête à la première erreur et vérifie que l'API répond
# réellement avant de se déclarer terminé.
set -euo pipefail

cd "$(dirname "$0")/.."

COMPOSE="docker compose -f docker-compose.prod.yml --env-file .env.prod"
BUILD=1
[ "${1:-}" = "--no-build" ] && BUILD=0

step() { printf "\n\033[1;36m▸ %s\033[0m\n" "$*"; }
fail() { printf "\n\033[1;31m✗ %s\033[0m\n" "$*" >&2; exit 1; }

# ── Contrôles préalables ──────────────────────────────────────────────────────
step "Vérification de la configuration"
[ -f .env.prod ] || fail ".env.prod introuvable. Partez de .env.prod.example :
    cp .env.prod.example .env.prod && \$EDITOR .env.prod"

for required in DOMAIN POSTGRES_USER POSTGRES_PASSWORD JWT_ACCESS_SECRET JWT_REFRESH_SECRET MINIO_ROOT_USER MINIO_ROOT_PASSWORD; do
  value=$(grep -E "^${required}=" .env.prod | cut -d= -f2- | tr -d '"' || true)
  [ -n "$value" ] || fail "$required n'est pas renseigné dans .env.prod"
  case "$value" in
    *remplace_moi*|*CHANGEME*) fail "$required contient encore sa valeur d'exemple" ;;
  esac
done

# Un secret trop court en production, c'est une faille, pas un détail.
for secret in JWT_ACCESS_SECRET JWT_REFRESH_SECRET; do
  length=$(grep -E "^${secret}=" .env.prod | cut -d= -f2- | tr -d '"' | wc -c | tr -d ' ')
  [ "$length" -ge 33 ] || fail "$secret fait moins de 32 caractères. Générez-le : openssl rand -hex 32"
done
echo "  configuration valide"

# ── Sauvegarde avant migration ────────────────────────────────────────────────
if $COMPOSE ps --status running 2>/dev/null | grep -q paps-postgres; then
  step "Sauvegarde de la base avant migration"
  ./scripts/backup.sh
fi

# ── Build ─────────────────────────────────────────────────────────────────────
if [ "$BUILD" -eq 1 ]; then
  step "Construction de l'image API"
  $COMPOSE build api
fi

# ── Démarrage ─────────────────────────────────────────────────────────────────
step "Démarrage de la pile"
# Les migrations sont jouées par l'API à son démarrage (voir apps/api/Dockerfile).
$COMPOSE up -d --remove-orphans

# ── Vérification ──────────────────────────────────────────────────────────────
step "Attente de l'API"
for attempt in $(seq 1 60); do
  state=$(docker inspect --format='{{.State.Health.Status}}' paps-api 2>/dev/null || echo "absent")
  case "$state" in
    healthy) echo "  API en bonne santé"; break ;;
    unhealthy) $COMPOSE logs --tail=40 api; fail "L'API démarre mais ne répond pas" ;;
  esac
  [ "$attempt" -eq 60 ] && { $COMPOSE logs --tail=40 api; fail "Délai dépassé"; }
  sleep 3
done

DOMAIN=$(grep -E '^DOMAIN=' .env.prod | cut -d= -f2- | tr -d '"')
step "Déploiement terminé"
$COMPOSE ps --format "table {{.Name}}\t{{.Status}}"
echo
echo "  API      https://${DOMAIN}/api/health"
echo "  Logs     $COMPOSE logs -f api"
echo "  Arrêt    $COMPOSE down"
echo
echo "  Le certificat TLS est demandé automatiquement par Caddy au premier appel"
echo "  sur https://${DOMAIN} (le DNS doit déjà pointer vers ce serveur)."
