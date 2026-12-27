#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f docker-compose.prod.yml)
PM2_PORT="${PORT:-3001}"

test -f .env || { echo 'Create a private .env from .env.production.example first'; exit 1; }
mode="${1:-pm2}"

case "$mode" in
  pm2)
    command -v pm2 >/dev/null
    command -v curl >/dev/null
    npm run release:check-env
    npm ci
    npx prisma generate
    npm run lint
    npm run typecheck
    npm test
    npm run check:routes
    npm run build
    npm run db:preflight -- --history-only
    npx prisma migrate deploy
    npm run db:preflight
    mkdir -p logs
    pm2 startOrReload ecosystem.config.js --env production --update-env
    pm2 save
    curl --fail --retry 15 --retry-delay 2 --retry-connrefused "http://127.0.0.1:${PM2_PORT}/api/ready"
    ;;
  docker)
    command -v docker >/dev/null
    "${COMPOSE[@]}" --profile tools build envcheck
    "${COMPOSE[@]}" --profile tools run --rm --no-deps envcheck
    "${COMPOSE[@]}" build app migrate
    "${COMPOSE[@]}" up -d --wait mysql
    "${COMPOSE[@]}" up --no-deps --force-recreate --exit-code-from migrate migrate
    "${COMPOSE[@]}" up -d --wait app nginx certbot
    ;;
  *) echo 'Usage: scripts/deploy.sh [pm2|docker]'; exit 1 ;;
esac
echo 'Deployment commands completed. Verify HTTPS, /api/ready and authenticated workflows.'
