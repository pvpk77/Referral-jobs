/**
 * Creates (or resets the password of) an admin account.
 *   DATABASE_URL=... ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='...' ADMIN_NAME='Your Name' pnpm --filter @rj/api create-admin
 */
import pg from 'pg';
import { hashPassword, validatePassword } from '@rj/core';

const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
if (!DATABASE_URL || !ADMIN_EMAIL || !ADMIN_PASSWORD) {
  console.error('Set DATABASE_URL, ADMIN_EMAIL and ADMIN_PASSWORD.');
  process.exit(1);
}
async function main() {
  validatePassword(ADMIN_PASSWORD!);
  const pool = new pg.Pool({ connectionString: DATABASE_URL });
  const hash = await hashPassword(ADMIN_PASSWORD!);
  await pool.query(
    `insert into users (role, email, password_hash, display_name, status) values ('admin', $1, $2, $3, 'approved')
     on conflict (email) do update set password_hash = excluded.password_hash, status = 'approved'`,
    [ADMIN_EMAIL!.toLowerCase(), hash, ADMIN_NAME ?? 'Admin']);
  await pool.end();
  console.log(`admin ready: ${ADMIN_EMAIL}`);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
