# syntax=docker/dockerfile:1.7
# R10 reproducible toolchain: Node and image content are both immutable.
FROM node:22.16.0-alpine@sha256:41e4389f3d988d2ed55392df4db1420ad048ae53324a8e2b7c6d19508288107e AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN test "$(node --version)" = "v22.16.0" \
    && test "$(npm --version)" = "10.9.2"

FROM base AS dependencies
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund

FROM base AS production-dependencies
ENV NODE_ENV=production
COPY package.json package-lock.json .npmrc ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --omit=dev --no-audit --no-fund

FROM base AS builder
ENV NEXT_PUBLIC_APP_NAME="Insideer Eye" \
    NEXT_PUBLIC_APP_ENV="production" \
    APP_ORIGIN="http://127.0.0.1:3000" \
    INTERNAL_API_ORIGIN="http://127.0.0.1:3000" \
    PERSISTENCE_MODE="postgres" \
    DATABASE_RUNTIME_URL="postgres://insideer_runtime:build-only@postgres:5432/insideer_eye" \
    DATABASE_SCHEDULER_URL="postgres://insideer_scheduler:build-only@postgres:5432/insideer_eye" \
    PLATFORM_INSTANCE_ID="build-only" \
    DATABASE_SSL="disable" \
    SESSION_COOKIE_SECURE="false" \
    INSIDEER_AGENT_PROVIDER="postgres" \
    AGENT_CONTROL_PLANE_MODE="postgres" \
    AGENT_LATEST_VERSION="0.20.0-beta.3" \
    NEXT_PUBLIC_APP_VERSION="0.63.3-r13.5-product-language-states"
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN mkdir -p public \
    && rm -f tsconfig.tsbuildinfo .tsbuildinfo \
    && npm run lockfile:check \
    && npm run typecheck \
    && npm run test:unit \
    && npm run verify:quality \
    && npm run build

# One-shot database-owner image. Deploy this as a migration job, never as the web runtime.
FROM base AS migrator
ENV NODE_ENV=production
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY package.json ./package.json
COPY database ./database
COPY scripts/migrate-database.mjs ./scripts/migrate-database.mjs
COPY scripts/check-production-config.mjs ./scripts/check-production-config.mjs
COPY scripts/load-env-files.mjs ./scripts/load-env-files.mjs
CMD ["sh", "-c", "node scripts/check-production-config.mjs --migration && exec node scripts/migrate-database.mjs"]

FROM base AS runtime
LABEL org.opencontainers.image.title="INSIDEER EYE" \
      org.opencontainers.image.version="0.63.3-r13.5-product-language-states"
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S insideer && adduser -S insideer -G insideer
COPY --from=production-dependencies --chown=insideer:insideer /app/node_modules ./node_modules
COPY --from=builder --chown=insideer:insideer /app/package.json ./package.json
COPY --from=builder --chown=insideer:insideer /app/.next ./.next
COPY --from=builder --chown=insideer:insideer /app/public ./public
COPY --from=builder --chown=insideer:insideer /app/scripts/check-production-config.mjs ./scripts/check-production-config.mjs
COPY --from=builder --chown=insideer:insideer /app/scripts/load-env-files.mjs ./scripts/load-env-files.mjs
COPY --from=builder --chown=insideer:insideer /app/scripts/p0-runtime-gate.mjs ./scripts/p0-runtime-gate.mjs
COPY --from=builder --chown=insideer:insideer /app/runtime/scheduled-hunt-runner.mjs ./runtime/scheduled-hunt-runner.mjs
USER insideer
EXPOSE 3000
CMD ["sh", "-c", "node scripts/check-production-config.mjs --production && exec ./node_modules/.bin/next start -H 0.0.0.0 -p 3000"]
