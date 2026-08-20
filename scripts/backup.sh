#!/bin/sh
set -eu

timestamp="$(date -u +%Y%m%dT%H%M%SZ)"
docker compose --env-file .env.server exec -T api \
  node dist-api/backup.js "/app/backups/exchange-announcements-${timestamp}.sqlite"
