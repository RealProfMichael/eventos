#!/bin/sh
set -eu
pnpm --filter @eventos/api exec prisma migrate deploy
export NODE_ENV=production
exec node apps/api/dist/main.js
