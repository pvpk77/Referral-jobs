#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu or Debian VPS for staging. Run as root on the server:
#   curl -fsSL <raw url of this file> | REPO_URL=https://github.com/pvpk77/Referral-jobs.git bash
# For a private repo, give REPO_URL a token: https://USER:TOKEN@github.com/pvpk77/Referral-jobs.git
# Staging without a domain: the script uses nip.io names that point at the server's own IP.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root"; exit 1; }
REPO_URL="${REPO_URL:?Set REPO_URL}"
DIR="${DIR:-/opt/referral-jobs}"
IP="${SERVER_IP:-$(curl -fsS4 https://api.ipify.org)}"
DASH="${IP//./-}"
APP_DOMAIN="${APP_DOMAIN:-app.${DASH}.nip.io}"
TRACKER_DOMAIN="${TRACKER_DOMAIN:-r.${DASH}.nip.io}"

if ! command -v docker >/dev/null; then
  apt-get update -y && apt-get install -y ca-certificates curl git openssl ufw
  curl -fsSL https://get.docker.com | sh
fi
apt-get install -y git openssl ufw >/dev/null

# Host firewall: SSH, HTTP, HTTPS only. The Linode Cloud Firewall must allow the same ports.
ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

if [ -d "$DIR/.git" ]; then git -C "$DIR" pull --ff-only; else git clone "$REPO_URL" "$DIR"; fi
cd "$DIR"

if [ ! -f .env.prod ]; then
  umask 077
  cat > .env.prod <<ENV
APP_DOMAIN=$APP_DOMAIN
TRACKER_DOMAIN=$TRACKER_DOMAIN
APP_URL=https://$APP_DOMAIN
POSTGRES_PASSWORD=$(openssl rand -hex 24)
FIELD_ENCRYPTION_KEY=$(openssl rand -base64 32)
# Staging runs on simulated payments. When you have Razorpay keys, fill them in and delete the PAYMENTS_MODE line.
PAYMENTS_MODE=fake
FAKE_GATEWAY_SECRET=$(openssl rand -hex 24)
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
SMTP_URL=
MAIL_FROM=ReferralJobs <no-reply@$APP_DOMAIN>
ENV
  echo
  echo "Wrote $DIR/.env.prod with fresh secrets. BACK UP FIELD_ENCRYPTION_KEY somewhere safe: without it saved payout details cannot be read."
  echo "Staging uses simulated payments (PAYMENTS_MODE=fake). Now run:"
else
  echo ".env.prod already exists, left unchanged. Run:"
fi
echo "  cd $DIR && docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build"
echo "App:     https://$APP_DOMAIN"
echo "Tracker: https://$TRACKER_DOMAIN"
