# Obrazy API, webu a MCP. Sestavení: docker compose --profile full build
# Výchozí cíle sdílejí jednu instalaci závislostí.

FROM node:24-bookworm-slim AS base
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@10.34.6 --activate
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/mcp/package.json apps/mcp/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/ai-core/package.json packages/ai-core/package.json
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY packages/shared packages/shared
COPY packages/ai-core packages/ai-core
COPY apps/api apps/api
COPY apps/web apps/web
COPY apps/mcp apps/mcp
ENV VITE_USE_MOCKS=false
RUN pnpm --filter @eventos/shared build \
  && pnpm --filter @eventos/ai-core build \
  && pnpm --filter @eventos/api exec prisma generate \
  && pnpm --filter @eventos/api build \
  && pnpm --filter @eventos/mcp build \
  && pnpm --filter @eventos/web build

FROM base AS api
EXPOSE 3000
CMD ["sh", "apps/api/docker-entrypoint.sh"]

FROM nginx:1.27-alpine AS web
RUN apk add --no-cache curl
# Jen tato proměnná se doplní do šablony. $host a $uri zůstanou direktivy nginx.
ENV API_UPSTREAM=http://api:3000
ENV NGINX_ENVSUBST_FILTER=API_UPSTREAM
COPY apps/web/nginx.conf.template /etc/nginx/templates/default.conf.template
COPY --from=base /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80

FROM base AS mcp
ENV MCP_HOST=0.0.0.0
EXPOSE 3001
CMD ["node", "apps/mcp/dist/server.js", "--http"]
