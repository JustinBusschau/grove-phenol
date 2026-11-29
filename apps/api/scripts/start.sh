#!/bin/sh
set -e

if [ -z "$DATABASE_URL_UNPOOLED" ]; then
  echo "DATABASE_URL_UNPOOLED must be set for Prisma migrations" >&2
  exit 1
fi

# Neon requires Prisma Migrate to use the direct connection. The env assignment
# applies only to this command; the API process keeps the pooled DATABASE_URL.
DATABASE_URL="$DATABASE_URL_UNPOOLED" pnpm exec prisma migrate deploy

exec node dist/src/main
