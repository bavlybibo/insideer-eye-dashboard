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
ENV NODE_ENV="production" \
    INSIDEER_ENVIRONMENT="production" \
    NEXT_PUBLIC_APP_NAME="Insideer Eye" \
    NEXT_PUBLIC_APP_ENV="production" \
    APP_ORIGIN="https://build.invalid" \
    INTERNAL_API_ORIGIN="https://build.invalid" \
    PERSISTENCE_MODE="postgres" \
    DATABASE_RUNTIME_URL="postgres://insideer_runtime:build-only@postgres:5432/insideer_eye" \
    DATABASE_SCHEDULER_URL="postgres://insideer_scheduler:build-only@postgres:5432/insideer_eye" \
    PLATFORM_INSTANCE_ID="build-only" \
    DATABASE_SSL="verify-full" \
    SESSION_COOKIE_SECURE="true" \
    INSIDEER_AGENT_PROVIDER="postgres" \
    AGENT_CONTROL_PLANE_MODE="postgres" \
    AGENT_LATEST_VERSION="0.20.0-beta.5" \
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
COPY scripts/bootstrap-database-roles.mjs ./scripts/bootstrap-database-roles.mjs
COPY scripts/migrate-database.mjs ./scripts/migrate-database.mjs
COPY scripts/check-production-config.mjs ./scripts/check-production-config.mjs
COPY scripts/load-env-files.mjs ./scripts/load-env-files.mjs
COPY deployment/environment-contract.mjs ./deployment/environment-contract.mjs
CMD ["sh", "-c", "node scripts/check-production-config.mjs --migration && exec node scripts/migrate-database.mjs"]

FROM alpine:3.22@sha256:5291449c3df73caf6ed85e649dec1b9e818b39a5d8c871e97afc13e9cd5e8fa8 AS runtime
LABEL org.opencontainers.image.title="INSIDEER EYE" \
      org.opencontainers.image.version="0.63.3-r13.5-product-language-states"
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
COPY --from=base /usr/local/bin/node /usr/local/bin/node
RUN apk add --no-cache \
        libgcc=14.2.0-r6 \
        libstdc++=14.2.0-r6 \
        zlib=1.3.2-r1 \
    && test "$(node --version)" = "v22.16.0" \
    && addgroup -S insideer \
    && adduser -S insideer -G insideer
COPY --from=production-dependencies --chown=insideer:insideer /app/node_modules ./node_modules
COPY --from=builder --chown=insideer:insideer /app/package.json ./package.json
COPY --from=builder --chown=insideer:insideer /app/.next ./.next
COPY --from=builder --chown=insideer:insideer /app/public ./public
COPY --from=builder --chown=insideer:insideer /app/scripts/check-production-config.mjs ./scripts/check-production-config.mjs
COPY --from=builder --chown=insideer:insideer /app/scripts/load-env-files.mjs ./scripts/load-env-files.mjs
COPY --from=builder --chown=insideer:insideer /app/scripts/p0-runtime-gate.mjs ./scripts/p0-runtime-gate.mjs
COPY --from=builder --chown=insideer:insideer /app/deployment/environment-contract.mjs ./deployment/environment-contract.mjs
COPY --from=builder --chown=insideer:insideer /app/runtime/scheduled-hunt-runner.mjs ./runtime/scheduled-hunt-runner.mjs
USER insideer
EXPOSE 3000
STOPSIGNAL SIGTERM
HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health/ready').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["sh", "-c", "node scripts/check-production-config.mjs --production && exec ./node_modules/.bin/next start -H 0.0.0.0 -p 3000"]
