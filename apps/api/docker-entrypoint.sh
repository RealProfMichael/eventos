#!/bin/sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  DATABASE_URL="$(node -e '
    const url = new URL("postgresql://localhost");
    url.username = process.env.POSTGRES_USER || "eventos";
    url.password = process.env.POSTGRES_PASSWORD || "eventos";
    url.hostname = process.env.DATABASE_HOST || "postgres";
    url.port = "5432";
    url.pathname = "/" + (process.env.POSTGRES_DB || "eventos");
    url.searchParams.set("schema", "public");
    process.stdout.write(url.toString());
  ')"
  export DATABASE_URL
fi

if [ "${NODE_ENV:-}" = "production" ]; then
  if [ -z "${JWT_SECRET:-}" ] || [ "$JWT_SECRET" = "dev-secret-change-me" ] || [ "${#JWT_SECRET}" -lt 32 ]; then
    echo "JWT_SECRET must be explicitly configured, differ from the development secret, and contain at least 32 characters." >&2
    exit 1
  fi
fi

exec "$@"
