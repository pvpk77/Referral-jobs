#!/usr/bin/env bash
# Empties the site for a fresh test. Keeps admin accounts, settings, plans and top-up amounts; deletes every brand,
# creator, campaign, task, payment, wallet, payout, ticket, notification, log and uploaded picture.
# A full backup is taken first. Run on the server:  cd /opt/referral-jobs && ./deploy/reset-data.sh
set -euo pipefail
cd "$(dirname "$0")/.."
DC=(docker compose -f docker-compose.prod.yml --env-file .env.prod)

if [ "${1:-}" != "--yes" ]; then
  echo "This deletes all brands, creators, campaigns, money records and uploads on $(grep -E '^APP_DOMAIN=' .env.prod | cut -d= -f2)."
  echo "Admin accounts, settings and plans stay. A backup is saved first."
  read -r -p "Type RESET to continue: " ok
  [ "$ok" = "RESET" ] || { echo "Stopped. Nothing changed."; exit 1; }
fi

mkdir -p backups
STAMP="$(date -u +%Y%m%d-%H%M%S)"
"${DC[@]}" exec -T postgres pg_dump -U rj -Fc rj > "backups/before-reset-$STAMP.dump"
tar -czf "backups/uploads-before-reset-$STAMP.tgz" uploads 2>/dev/null || true
echo "Backup: backups/before-reset-$STAMP.dump"

"${DC[@]}" exec -T postgres psql -v ON_ERROR_STOP=1 -U rj -d rj < deploy/reset-data.sql

# Pictures on disk that no longer belong to anyone (admin pictures are kept).
keep="$("${DC[@]}" exec -T postgres psql -U rj -d rj -Atc 'select key from uploads')"
removed=0
if [ -d uploads ]; then
  for f in uploads/*; do
    [ -f "$f" ] || continue
    if ! grep -qxF "$(basename "$f")" <<<"$keep"; then rm -f "$f"; removed=$((removed + 1)); fi
  done
fi
echo "Removed $removed uploaded pictures."
echo "Done. Sign in as admin and start testing. To undo: restore backups/before-reset-$STAMP.dump with pg_restore."
