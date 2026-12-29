.DEFAULT_GOAL := help
.PHONY: help setup up down api mobile-ios mobile-android db-migrate db-seed db-studio test build deploy backup logs ps clean

## ─── Développement ──────────────────────────────────────────────────────────

help: ## Affiche cette aide
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) \
		| awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'

setup: ## Installation complète (dépendances + infra + base + données de démo)
	pnpm install
	pnpm --filter @paps/shared build
	@test -f .env || (sed -e "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$$(openssl rand -hex 32)|" \
		-e "s|^JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=$$(openssl rand -hex 32)|" \
		.env.example > .env && cp .env apps/api/.env && echo "  .env créé")
	docker compose up -d postgres redis minio
	@echo "  attente de PostgreSQL…"
	@until docker exec paps-postgres pg_isready -U paps -d paps >/dev/null 2>&1; do sleep 1; done
	pnpm --filter @paps/api exec prisma migrate deploy
	pnpm --filter @paps/api db:seed
	@echo "\n  Prêt. Lancez l'API :  make api"

up: ## Démarre l'infra locale (PostgreSQL + Redis + MinIO)
	docker compose up -d postgres redis minio

down: ## Arrête l'infra locale
	docker compose stop postgres redis minio

# Les trois cibles ci-dessous démarrent des serveurs qui tournent en continu :
# à lancer dans TON terminal, chacune dans son onglet, pour garder les logs
# sous les yeux et pouvoir les arrêter avec Ctrl+C.

api: ## [onglet 1] API en mode watch, port 4800
	pnpm --filter @paps/api dev

metro: ## [onglet 2] Bundler Metro, port 4810
	pnpm --filter @paps/mobile start

mobile-ios: ## [onglet 3] Compile et lance sur le simulateur iOS
	pnpm --filter @paps/mobile ios

mobile-android: ## [onglet 3] Compile et lance sur l'émulateur Android
	pnpm --filter @paps/mobile android

emulator: ## Démarre l'émulateur Android (Pixel 8)
	$$ANDROID_HOME/emulator/emulator -avd Paps_Pixel_8 &

pods: ## Réinstalle les pods iOS (après tout changement de dépendances)
	pnpm --filter @paps/mobile pods

## ─── Base de données ────────────────────────────────────────────────────────

db-migrate: ## Crée et applique une migration (make db-migrate name=ajout_xxx)
	pnpm --filter @paps/api exec prisma migrate dev --name $(name)

db-seed: ## Recharge les données de démonstration
	pnpm --filter @paps/api db:seed

annuaire-sante: ## Importe/actualise le répertoire national des professionnels de santé
	./scripts/import-annuaire-sante.sh

db-studio: ## Ouvre Prisma Studio (exploration de la base)
	pnpm --filter @paps/api db:studio

## ─── Qualité ────────────────────────────────────────────────────────────────

test: ## Vérifie les règles métier sur l'API en cours d'exécution
	./scripts/test-api.sh
	./scripts/test-children.sh
	./scripts/test-messagerie.sh
	./scripts/test-verification.sh
	./scripts/test-otp.sh
	./scripts/test-espace-parent.sh
	./scripts/test-reservation.sh
	./scripts/test-espace-praticien.sh
	./scripts/test-cycle-rendez-vous.sh
	./scripts/test-parcours-suivi.sh
	./scripts/test-monetisation.sh
	./scripts/test-pertinence.sh
	./scripts/test-identifiants.sh

build: ## Compile tous les paquets
	pnpm -r build

## ─── Production ─────────────────────────────────────────────────────────────

deploy: ## Déploie en production (build + démarrage + vérification)
	./scripts/deploy.sh

backup: ## Sauvegarde la base de production
	./scripts/backup.sh

logs: ## Suit les logs de l'API de production
	docker compose -f docker-compose.prod.yml --env-file .env.prod logs -f api

ps: ## État des conteneurs de production
	docker compose -f docker-compose.prod.yml --env-file .env.prod ps

clean: ## Supprime node_modules et les artefacts de build
	find . -name node_modules -maxdepth 3 -type d -prune -exec rm -rf {} +
	rm -rf apps/api/dist packages/shared/dist
