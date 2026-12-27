#!/usr/bin/env bash
# Issue the first Let's Encrypt certificate for the Docker deployment.
# Port 80 must be free: run this once before `scripts/deploy.sh docker`.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -f .env ]; then
  env_value() {
    sed -n "s/^$1=//p" .env | tail -n 1 | sed 's/^"//; s/"$//'
  }
  APP_DOMAIN="${APP_DOMAIN:-$(env_value APP_DOMAIN)}"
  LETSENCRYPT_EMAIL="${LETSENCRYPT_EMAIL:-$(env_value LETSENCRYPT_EMAIL)}"
fi

: "${APP_DOMAIN:?Set APP_DOMAIN in .env or export it for this command}"
: "${LETSENCRYPT_EMAIL:?Set LETSENCRYPT_EMAIL in .env or export it for this command}"
command -v docker >/dev/null

mkdir -p certbot/conf certbot/www
if [ -f "certbot/conf/live/$APP_DOMAIN/fullchain.pem" ]; then
  echo "Certificate for $APP_DOMAIN already exists; skipping initial issuance."
  exit 0
fi

docker run --rm --name smartop-certbot-bootstrap \
  -p 80:80 \
  -v "$PWD/certbot/conf:/etc/letsencrypt" \
  -v "$PWD/certbot/www:/var/www/certbot" \
  certbot/certbot:latest certonly --standalone \
  --non-interactive --agree-tos --email "$LETSENCRYPT_EMAIL" \
  -d "$APP_DOMAIN"

echo "Certificate issued. Start the stack with: bash scripts/deploy.sh docker"
