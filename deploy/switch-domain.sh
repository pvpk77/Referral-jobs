#!/usr/bin/env bash
# Move the site to a new domain. Run on the server, in /opt/referral-jobs:
#   ./deploy/switch-domain.sh creatorpayin.com go.creatorpayin.com www.creatorpayin.com
# The third name is optional: it redirects to the first. Point every name at this server in DNS first
# (A records). Caddy then gets the HTTPS certificates by itself.
set -euo pipefail
APP="${1:?app domain}"; TRK="${2:?tracker domain}"; WWW="${3:-}"
cd "$(dirname "$0")/.."
ME="$(curl -fsS https://api.ipify.org || true)"
for h in "$APP" "$TRK" ${WWW:+"$WWW"}; do
  got="$(getent hosts "$h" | awk '{print $1}' | head -1 || true)"
  if [ -z "$got" ] || { [ -n "$ME" ] && [ "$got" != "$ME" ]; }; then
    echo "DNS check failed: $h resolves to '${got:-nothing}', this server is '${ME:-unknown}'. Wait for DNS and run again."; exit 1
  fi
done
cp .env.prod ".env.prod.bak.$(date +%s)"
set_kv() { if grep -q "^$1=" .env.prod; then sed -i "s|^$1=.*|$1=$2|" .env.prod; else echo "$1=$2" >> .env.prod; fi; }
set_kv APP_DOMAIN "$APP"; set_kv TRACKER_DOMAIN "$TRK"; set_kv APP_URL "https://$APP"
set_kv MAIL_FROM "CreatorPayin <no-reply@$APP>"
if [ -n "$WWW" ]; then set_kv WWW_DOMAIN "$WWW"; fi
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
sleep 15
curl -fsS "https://$APP/api/health" && echo && echo "Live: https://$APP   Tracker: https://$TRK"
