# Referral-jobs (CreatorPayin.org)

Managed promotion marketplace connecting Brands, Creators and an Admin. Brands buy plans (credits), admin approves campaigns and prices tasks, creators deliver eligible views and earn rewards that are redeemed monthly.

## Stack
TypeScript monorepo (pnpm + Turborepo)

| Path | What |
|---|---|
| `apps/web` | Next.js app for the brand, creator and admin UIs |
| `apps/api` | NestJS (Fastify) API |
| `apps/tracker` | Small Fastify service for link redirects and view counting |
| `packages/db` | PostgreSQL migrations, ledger posting helper and database tests |
| `packages/ui` | Shared design system (tokens and styles) |

PostgreSQL 16 holds the data and enforces the money rules; Redis is for queues, counters and rate limits.

## Run locally
```bash
cp .env.example .env
pnpm install
pnpm db:up          # Postgres and Redis in Docker
pnpm db:migrate
pnpm dev
```
Tests: `DATABASE_URL=postgres://rj:rj@localhost:5432/rj pnpm test` (needs Postgres; creates and drops its own test databases).

## Money rules enforced in the database
- All amounts are integer paise (INR).
- Every ledger transaction must balance to zero, checked at commit.
- Ledger rows are immutable; balances change only through ledger entries.
- Customer wallets cannot go below zero.
- One active assignee per task, one open redemption per user, one active plan per brand.

## Deploy to a VPS

1. Point two DNS names at the server: one for the app (`APP_DOMAIN`) and one for tracked links (`TRACKER_DOMAIN`). Put the tracker name behind Cloudflare if you want its country header (`cf-ipcountry`) for the India-only view rule.
2. `cp .env.prod.example .env.prod` and fill it in. Generate `POSTGRES_PASSWORD` and `FIELD_ENCRYPTION_KEY` (`openssl rand -base64 32`). Keep a separate copy of the encryption key: without it saved payout details cannot be read.
3. `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build`. Migrations run first, then the API, tracker, web app and Caddy (automatic HTTPS).
4. Create the first admin: `docker compose -f docker-compose.prod.yml run --rm -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD=... -e ADMIN_NAME="Your Name" api pnpm run create-admin`.
5. In Razorpay, set the webhook URL to `https://APP_DOMAIN/api/webhooks/razorpay` with the same secret as `RAZORPAY_WEBHOOK_SECRET`.
6. Backups: `deploy/backup.sh` writes a compressed dump and keeps 14 days. Schedule it with cron and copy the files off the server.

Redis is not used yet; background jobs run inside the API on a 15-minute schedule guarded by a Postgres advisory lock. Run one API container only until a real queue is added.

### First setup on a fresh server

`deploy/bootstrap-vps.sh` installs Docker, opens only ports 22, 80 and 443, clones the repo and writes `.env.prod` with generated secrets. With no domain it uses `app.<ip>.nip.io` and `r.<ip>.nip.io`, which Caddy can get real certificates for. If the cloud provider has its own firewall (Linode Cloud Firewall, for example), allow the same three ports there too.

Outgoing email: some providers block SMTP ports on new servers (Linode does until you ask). Request it, or use the provider's mail API instead of SMTP.

### Server that already runs nginx

If nginx already holds ports 80 and 443, leave it running and start the stack with `-f docker-compose.prod.yml -f docker-compose.nginx.yml`. Caddy is switched off, web and tracker listen on `127.0.0.1:3100` and `:4100`, and `deploy/nginx-staging.conf` forwards the two staging names to them. Get certificates with certbot.

### Updating a running server

Always rebuild the migration image together with the app images, so new database migrations ship with the code that needs them:

```
git pull
docker compose -f docker-compose.prod.yml --env-file .env.prod build migrate api web
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d
```

Building only `api` and `web` leaves the database without the new columns, and registration and other writes fail with a 500.
