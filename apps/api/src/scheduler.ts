import { Inject, Injectable, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import type { Pool } from 'pg';
import { runDailyJobs } from '@rj/core';
import { PG_POOL } from './db.module';

/** Runs the housekeeping jobs every 15 minutes. A database lock makes sure only one server instance does the work. */
@Injectable()
export class Scheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  constructor(@Inject(PG_POOL) private pool: Pool) {}

  onApplicationBootstrap() {
    if (process.env.DISABLE_SCHEDULER === '1' || process.env.NODE_ENV === 'test') return;
    const tick = () => runDailyJobs(this.pool).catch((e) => console.error('scheduled jobs failed', e));
    this.timer = setInterval(tick, 15 * 60_000);
    this.timer.unref();
    void tick();
  }

  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }
}
