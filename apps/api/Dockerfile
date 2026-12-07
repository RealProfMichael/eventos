FROM node:24-alpine AS build
ENV PNPM_HOME="/pnpm" PATH="/pnpm:$PATH"
RUN corepack enable && corepack prepare pnpm@10.34.6 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @eventos/api... build
RUN pnpm --filter @eventos/api deploy --prod --legacy /prod
RUN cp apps/api/prisma/schema.prisma /prod/prisma/schema.prisma && \
  cd /prod && node node_modules/prisma/build/index.js generate --schema prisma/schema.prisma

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN apk add --no-cache openssl && addgroup -S eventos && adduser -S eventos -G eventos
COPY --from=build --chown=eventos:eventos /prod ./
USER eventos
EXPOSE 3000
CMD ["node", "dist/main.js"]
