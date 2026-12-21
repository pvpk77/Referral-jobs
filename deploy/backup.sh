#!/bin/sh
# Nightly database backup. Cron: 30 2 * * * cd /opt/referral-jobs && ./deploy/backup.sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p backups
F="backups/rj-$(date -u +%Y%m%d-%H%M).dump"
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U rj -Fc rj > "$F"
tar -czf "backups/uploads-$(date -u +%Y%m%d-%H%M).tgz" uploads 2>/dev/null || true
find backups -name 'rj-*.dump' -mtime +14 -delete
find backups -name 'uploads-*.tgz' -mtime +14 -delete
echo "wrote $F"
# Copy backups off this server too (rclone, S3, another host). A backup on the same disk is not a backup.
