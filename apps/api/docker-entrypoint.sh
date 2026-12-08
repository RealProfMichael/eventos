#!/bin/sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  DATABASE_URL="$(node -e '
    const encodeComponent = (value) => encodeURIComponent(value).replace(/[!\x27()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    const location = new URL("postgresql://localhost");
    location.hostname = process.env.DATABASE_HOST || "postgres";
    location.port = "5432";
    location.pathname = "/" + encodeComponent(process.env.POSTGRES_DB || "eventos");
    location.searchParams.set("schema", "public");
    const username = encodeComponent(process.env.POSTGRES_USER || "eventos");
    const password = encodeComponent(process.env.POSTGRES_PASSWORD || "eventos");
    process.stdout.write(`${location.protocol}//${username}:${password}@${location.host}${location.pathname}${location.search}`);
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
