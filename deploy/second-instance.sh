#!/usr/bin/env bash
# Runs a second, separate copy of CreatorPayin on this server, next to the existing one in /opt/referral-jobs.
# The existing site keeps its code, database and settings; only its web server learns two new names.
#
#   ADMIN_EMAIL=you@example.com bash /opt/creatorpayin-setup.sh
#
# Defaults: https://creatorpayin.projectair.in (tracked links on r.creatorpayin.projectair.in), code in
# /opt/creatorpayin, its own database. Point both names at this server in DNS first (A records).
# Safe to run again: it updates the code, rebuilds and keeps the data. Set DEMO=0 to skip demo data.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
APP="${APP_DOMAIN:-creatorpayin.projectair.in}"
TRK="${TRACKER_DOMAIN:-r.$APP}"
NEW="${NEW_DIR:-/opt/creatorpayin}"
OLD="${OLD_DIR:-/opt/referral-jobs}"
PROJECT="${PROJECT:-creatorpayin}"
OLD_NET="${OLD_NETWORK:-referraljobs_default}"
ADMIN_EMAIL="${ADMIN_EMAIL:?Set ADMIN_EMAIL: the admin sign-in for the new site}"
REPO_URL="${REPO_URL:-$(git -C "$OLD" remote get-url origin)}"
say() { printf '\n== %s\n' "$*"; }

say "Checking DNS"
ME="$(curl -fsS4 https://api.ipify.org)"
for h in "$APP" "$TRK"; do
  got="$(getent ahostsv4 "$h" | awk 'NR==1{print $1}' || true)"
  [ "$got" = "$ME" ] || { echo "$h points to '${got:-nothing}', this server is $ME. DNS can take a few minutes; run again then."; exit 1; }
done
echo "ok: $APP and $TRK point here ($ME)"

say "Code (latest) in $NEW"
if [ -d "$NEW/.git" ]; then git -C "$NEW" pull --ff-only; else git clone "$REPO_URL" "$NEW"; fi
cd "$NEW"

# The existing site's web server (Caddy, in $OLD) owns ports 80 and 443. The new copy publishes its web and tracker
# only on the private gateway address of that site's Docker network, where Caddy can reach them and the internet cannot.
docker network inspect "$OLD_NET" >/dev/null 2>&1 || { echo "Docker network $OLD_NET not found. Is the existing site running?"; exit 1; }
GW="$(docker network inspect "$OLD_NET" -f '{{(index .IPAM.Config 0).Gateway}}')"
[ -n "$GW" ] || { echo "Could not read the gateway of $OLD_NET."; exit 1; }

say "Settings (.env.prod)"
if [ ! -f .env.prod ]; then
  umask 077
  old() { grep -E "^$1=" "$OLD/.env.prod" 2>/dev/null | tail -1 | cut -d= -f2- || true; }
  cat > .env.prod <<ENV
APP_DOMAIN=$APP
TRACKER_DOMAIN=$TRK
APP_URL=https://$APP
POSTGRES_PASSWORD=$(openssl rand -hex 24)
FIELD_ENCRYPTION_KEY=$(openssl rand -base64 32)
# Demo copy: simulated payments and the admin test tools, like the first staging site.
PAYMENTS_MODE=fake
FAKE_GATEWAY_SECRET=$(openssl rand -hex 24)
ENABLE_TEST_TOOLS=true
SHOW_EMAIL_CODES=$(old SHOW_EMAIL_CODES || true)
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
SMTP_URL=$(old SMTP_URL)
MAIL_FROM=CreatorPayin <no-reply@$APP>
ENV
  sed -i 's/^SHOW_EMAIL_CODES=$/SHOW_EMAIL_CODES=true/' .env.prod
  echo "Wrote $NEW/.env.prod with fresh secrets."
else
  echo ".env.prod already there, kept."
fi

cat > docker-compose.second.yml <<YML
# Written by deploy/second-instance.sh: no web server of its own; web and tracker reachable from the first site's Caddy.
services:
  caddy: { profiles: ["off"] }
  web: { ports: ["$GW:3200:3000"] }
  tracker: { ports: ["$GW:4200:4100"] }
YML
DC=(docker compose -p "$PROJECT" -f docker-compose.prod.yml -f docker-compose.second.yml --env-file .env.prod)

say "Building and starting (a few minutes)"
"${DC[@]}" up -d --build

say "Routing the new names through the existing web server"
CF="$OLD/deploy/Caddyfile"
if ! grep -q "# second copy: $APP" "$CF"; then
  cp "$CF" "$CF.bak.$(date +%s)"
  # Append in place (same file), so the running Caddy container sees it.
  cat >> "$CF" <<CADDY

# second copy: $APP (added by deploy/second-instance.sh)
$APP {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	header -Server
	reverse_proxy $GW:3200
}
$TRK {
	reverse_proxy $GW:4200
}
CADDY
fi
( cd "$OLD" && docker compose -f docker-compose.prod.yml --env-file .env.prod exec -T caddy caddy reload --config /etc/caddy/Caddyfile )

say "Waiting for https://$APP (the certificate can take a minute)"
for i in $(seq 1 60); do
  if curl -fsS "https://$APP/api/health" >/dev/null 2>&1 && curl -fsS "https://$TRK/health" >/dev/null 2>&1; then echo "live"; break; fi
  [ "$i" = 60 ] && { echo "Not answering yet. Check: ${DC[*]} logs --tail 50"; exit 1; }
  sleep 5
done

say "Admin account"
PW_FILE="$NEW/.admin-password"
if [ ! -f "$PW_FILE" ]; then (umask 077; echo "Cp$(openssl rand -hex 6)a9" > "$PW_FILE"); fi
ADMIN_PASSWORD="$(cat "$PW_FILE")"
"${DC[@]}" run --rm -e ADMIN_EMAIL="$ADMIN_EMAIL" -e ADMIN_PASSWORD="$ADMIN_PASSWORD" -e ADMIN_NAME="Admin" api pnpm run create-admin

if [ "${DEMO:-1}" = 1 ] && [ ! -f "$NEW/.demo-done" ]; then
  say "Demo data (brands, creators, campaigns, tasks, claims, payouts)"
  docker run --rm -v "$NEW/deploy:/d:ro" -e BASE="https://$APP" -e ADMIN_EMAIL="$ADMIN_EMAIL" -e ADMIN_PASSWORD="$ADMIN_PASSWORD" node:22-slim node /d/demo-seed.mjs --yes
  docker run --rm -v "$NEW/deploy:/d:ro" -e BASE="https://$APP" -e ADMIN_EMAIL="$ADMIN_EMAIL" -e ADMIN_PASSWORD="$ADMIN_PASSWORD" node:22-slim node /d/demo-more.mjs --yes
  touch "$NEW/.demo-done"
fi

say "Done"
echo "Site:     https://$APP"
echo "Links:    https://$TRK"
echo "Admin:    $ADMIN_EMAIL"
echo "Password: $ADMIN_PASSWORD   (also in $PW_FILE; change it after signing in)"
echo "Demo brand and creator logins: the @demo.rj.test accounts, password DemoPassw0rd!"
echo
echo "To update this copy later:"
echo "  cd $NEW && git pull && ${DC[*]} up -d --build"
echo "The first site ($OLD) is untouched apart from two new blocks at the end of its Caddyfile."
