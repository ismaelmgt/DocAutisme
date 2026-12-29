# Image de production de l'API PAP's.
# Build depuis la RACINE du monorepo (le contexte doit contenir packages/shared) :
#   docker build -f apps/api/Dockerfile -t paps-api .
#   docker compose -f docker-compose.prod.yml build api

FROM node:24-alpine AS base
RUN corepack enable
# pnpm refuse certaines opérations sans TTY : on lui indique qu'on est en CI.
ENV CI=true
WORKDIR /app

# ── Dépendances complètes (pour compiler) ─────────────────────────────────────
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
RUN pnpm install --frozen-lockfile

# ── Compilation ───────────────────────────────────────────────────────────────
FROM deps AS build
COPY packages/shared ./packages/shared
COPY apps/api ./apps/api
RUN pnpm --filter @paps/shared build \
 && pnpm --filter @paps/api exec prisma generate \
 && pnpm --filter @paps/api build

# ── Dépendances de production seules ──────────────────────────────────────────
# Étape distincte : elle exclut le compilateur TypeScript, la CLI Nest, webpack
# et esbuild, qui n'ont plus rien à faire dans l'image finale.
FROM base AS prod-deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/shared/package.json ./packages/shared/
COPY apps/api/package.json ./apps/api/
RUN pnpm install --frozen-lockfile --prod
# Le client Prisma est régénéré ici, contre ces node_modules-là.
COPY apps/api/prisma ./apps/api/prisma
RUN pnpm --filter @paps/api exec prisma generate

# ── Runtime ───────────────────────────────────────────────────────────────────
FROM base AS runtime
ENV NODE_ENV=production
RUN addgroup -S paps && adduser -S paps -G paps

COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/api/node_modules ./apps/api/node_modules
COPY --from=prod-deps /app/apps/api/prisma ./apps/api/prisma
COPY --from=build /app/packages/shared/dist ./packages/shared/dist
COPY --from=build /app/packages/shared/package.json ./packages/shared/
COPY --from=build /app/apps/api/dist ./apps/api/dist
COPY --from=build /app/apps/api/package.json ./apps/api/

RUN chown -R paps:paps /app
USER paps
WORKDIR /app/apps/api
EXPOSE 4000

# Les migrations sont appliquées au démarrage : un déploiement ne peut pas
# partir avec un schéma de base en retard sur le code.
CMD ["sh", "-c", "./node_modules/.bin/prisma migrate deploy && node dist/main.js"]
