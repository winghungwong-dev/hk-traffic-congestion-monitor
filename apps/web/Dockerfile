# syntax=docker/dockerfile:1.7

# -----------------------------------------------------------------------------
# Stage 1: Build React + Vite + Tailwind static PWA bundle
# -----------------------------------------------------------------------------
FROM node:26-alpine AS builder

WORKDIR /app

ARG VITE_API_BASE_URL=""
ARG VITE_CSDI_DIRECT_URL=""
ARG VITE_REFRESH_INTERVAL_MS="120000"

ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
ENV VITE_CSDI_DIRECT_URL=${VITE_CSDI_DIRECT_URL}
ENV VITE_REFRESH_INTERVAL_MS=${VITE_REFRESH_INTERVAL_MS}

COPY package.json tsconfig.json vite.config.ts tailwind.config.js postcss.config.js ./
RUN npm install --no-audit --no-fund

COPY index.html ./
COPY public ./public
COPY src ./src

RUN npm run build

# -----------------------------------------------------------------------------
# Stage 2: Unprivileged Nginx static server + optional /api reverse proxy
# -----------------------------------------------------------------------------
FROM nginxinc/nginx-unprivileged:1.27-alpine AS runner

ENV API_UPSTREAM=http://api:3001
ENV NGINX_ENVSUBST_OUTPUT_DIR=/etc/nginx/conf.d

COPY nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=builder /app/dist /usr/share/nginx/html

USER 101

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1

CMD ["nginx", "-g", "daemon off;"]
