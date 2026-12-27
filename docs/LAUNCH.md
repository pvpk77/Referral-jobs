# Launch checklist

What must be true before real brands and creators use CreatorPayin. Items marked **Client** need information or a decision from the client.

## 1. Business details (Client)
- [ ] Plan table: names, prices in INR, campaign limits, validity. Sample plans are in use now (Starter, Growth, Business).
- [ ] Top-up packs and the minimum campaign budget.
- [ ] Brand refund minimum in INR (sample: ₹1,000) and creator redemption minimum (sample: ₹500).
- [ ] Company name and address for payment receipts. Set these in Admin → Settings → Receipts. No GST or TDS is applied (client decision, Dec 2026).
- [ ] Final Terms of service and Privacy policy text, to replace the drafts in `apps/web/app/terms` and `apps/web/app/privacy`. After the text changes, update `TERMS_VERSION` in `packages/core/src/auth.ts`.
- [ ] Allowed view countries (default IN), daily view rule and minimum delivery percentage.

## 2. Payments
- [ ] Razorpay account: test keys first, then live keys. Set `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` and `NEXT_PUBLIC_RAZORPAY_KEY_ID` in `.env.prod`.
- [ ] Add the webhook `https://APP_DOMAIN/api/webhooks/razorpay` in the Razorpay dashboard (event: `payment.captured`, `payment.failed`).
- [ ] Test with Razorpay test mode: a successful payment, a failed one, a repeated webhook, a closed checkout.
- [ ] Remove `PAYMENTS_MODE=fake` and `FAKE_GATEWAY_SECRET` from `.env.prod`. The fake gateway is for staging only and must never run for real customers.

## 3. Email
- [ ] SMTP provider (for example Amazon SES). Set `SMTP_URL` and `MAIL_FROM`. Without it, notices and password-reset links stay queued and nobody receives them.
- [ ] Check SPF, DKIM and DMARC for the sending domain.
- [ ] Send a real test: registration approved, password reset, payout paid.
- [ ] If the host blocks outbound SMTP ports (Linode does by default), request them to be opened or use the provider's HTTPS API.

## 4. Server and domain
- [ ] Production VPS approved by the client (provider, region, cost). Run `deploy/bootstrap-vps.sh` as root, then fill `.env.prod`.
- [ ] Domain: **creatorpayin.com** (final). In its DNS, add three A records pointing to the server's IP: `@` (creatorpayin.com), `www` and `go` (the tracker, so creator links look like `go.creatorpayin.com/r/ab12cd`).
- [ ] In `.env.prod`: `APP_DOMAIN=creatorpayin.com`, `TRACKER_DOMAIN=go.creatorpayin.com`, `WWW_DOMAIN=www.creatorpayin.com`, `APP_URL=https://creatorpayin.com`, `MAIL_FROM=CreatorPayin <no-reply@creatorpayin.com>`. On a server already running, `./deploy/switch-domain.sh creatorpayin.com go.creatorpayin.com www.creatorpayin.com` does this and checks DNS first.
- [ ] Firewall: allow 80 and 443, and SSH only from known addresses.
- [ ] Run exactly one API container: scheduled jobs and the rate limiter run inside it.
- [ ] Start with `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build`. Always pass `--env-file .env.prod`.
- [ ] Create the first admin with `create-admin`, then change the password and keep it in a password manager.
- [ ] Nightly backup: `30 2 * * * cd /opt/referral-jobs && ./deploy/backup.sh`. Copy backups off the server. Do one test restore.
- [ ] **Back up `FIELD_ENCRYPTION_KEY` separately.** Without it, saved UPI and bank details cannot be read.
- [ ] Server updates, SSH keys only, no password login.

## 5. Security
- [ ] Rate limits, security headers and HSTS are on (this release). Check headers on the live site.
- [ ] Add a Content-Security-Policy after Razorpay checkout is tested (the checkout script and frame need allowing).
- [ ] Review `.env.prod` permissions (`chmod 600`) and that no secret is in the repo.
- [ ] Admin accounts: only real staff. Remove sample accounts.

## 6. Acceptance run on staging (the person testing)
Register a brand and a creator → admin approves both → brand buys a plan → brand creates a campaign → admin approves and assigns it → open the tracked link several times → progress moves → creator claims → admin approves → creator redeems on the 24th–25th → admin marks paid → both wallets and receipts look right. Also: creator adds a post link and sends a view count with a screenshot → admin counts it (or edits it) in Tasks → progress moves. Repeat on a phone.

## 7. Not built yet
SMS (needs DLT registration), credit notes, Redis/BullMQ job queue (not needed at launch volume), Content-Security-Policy.
