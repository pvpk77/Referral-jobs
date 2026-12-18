import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { Pool } from 'pg';
import { flushNotifications, mailerFromEnv, runDailyJobs } from '@rj/core';
import { PG_POOL } from './db.module';

/** Runs the housekeeping jobs every 15 minutes. A database lock makes sure only one server instance does the work. */
@Injectable()
export class Scheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private mailTimer?: NodeJS.Timeout;
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  onApplicationBootstrap() {
    if (process.env.DISABLE_SCHEDULER === '1' || process.env.NODE_ENV === 'test') return;
    const tick = () => runDailyJobs(this.pool).catch((e) => console.error('scheduled jobs failed', e));
    this.timer = setInterval(tick, 15 * 60_000);
    this.timer.unref();
    void tick();
    // Email goes out within a minute. Safe on several servers: rows are claimed with SKIP LOCKED.
    const mailer = mailerFromEnv();
    if (!mailer) console.warn('SMTP_URL is not set: emails stay queued and nothing is sent');
    const mail = () => flushNotifications(this.pool, mailer).catch((e) => console.error('email flush failed', e));
    this.mailTimer = setInterval(mail, 60_000);
    this.mailTimer.unref();
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); if (this.mailTimer) clearInterval(this.mailTimer); }
}
