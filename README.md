# Referral-jobs (ReferralJobs.org)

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
