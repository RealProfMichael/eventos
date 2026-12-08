FROM node:24-alpine AS build
ENV PNPM_HOME="/pnpm" PATH="/pnpm:$PATH"
RUN corepack enable && corepack prepare pnpm@10.34.6 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @eventos/mcp... build
RUN pnpm --filter @eventos/mcp deploy --prod --legacy /prod
RUN mkdir -p /prod/dist && cp -R apps/mcp/dist/. /prod/dist/

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S eventos && adduser -S eventos -G eventos
COPY --from=build --chown=eventos:eventos /prod ./
USER eventos
EXPOSE 3001
CMD ["node", "dist/server.js", "--http"]
