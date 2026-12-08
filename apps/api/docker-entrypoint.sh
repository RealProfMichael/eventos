#!/bin/sh
set -eu

if [ "${NODE_ENV:-}" = "production" ]; then
  if [ -z "${JWT_SECRET:-}" ] || [ "$JWT_SECRET" = "dev-secret-change-me" ] || [ "${#JWT_SECRET}" -lt 32 ]; then
    echo "JWT_SECRET must be explicitly configured, differ from the development secret, and contain at least 32 characters." >&2
    exit 1
  fi
fi

exec "$@"
