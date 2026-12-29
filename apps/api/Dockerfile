# syntax=docker/dockerfile:1.7

# -----------------------------------------------------------------------------
# Stage 1: Build TypeScript & compile native SQLite bindings on Node 20 Alpine
# -----------------------------------------------------------------------------
FROM node:26-alpine AS builder

WORKDIR /app

# Build toolchain fallback for better-sqlite3 on architectures without prebuilds
RUN apk add --no-cache python3 make g++

COPY package.json tsconfig.json ./
RUN npm install --no-audit --no-fund

COPY src ./src
RUN npm run build && npm prune --omit=dev

# -----------------------------------------------------------------------------
# Stage 2: Minimal hardened production runtime (non-root user)
# -----------------------------------------------------------------------------
FROM node:26-alpine AS runner

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3001
ENV SQLITE_DB_PATH=/app/data/traffic.db

WORKDIR /app

# Create dedicated non-root user and runtime data directory
RUN addgroup -g 1001 -S appgroup \
  && adduser -u 1001 -S appuser -G appgroup \
  && mkdir -p /app/data \
  && chown -R appuser:appgroup /app

COPY --from=builder --chown=appuser:appgroup /app/package.json ./
COPY --from=builder --chown=appuser:appgroup /app/node_modules ./node_modules
COPY --from=builder --chown=appuser:appgroup /app/dist ./dist

USER appuser

EXPOSE 3001

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3001/api/health || exit 1

CMD ["node", "dist/index.js"]
