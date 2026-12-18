import { Global, Inject, Injectable, Module, type OnModuleDestroy } from '@nestjs/common';
import pg from 'pg';

export const PG_POOL = 'PG_POOL';

@Injectable()
class PoolShutdown implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private pool: pg.Pool) {}
  async onModuleDestroy() { await this.pool.end(); }
}

@Global()
@Module({
  providers: [
    {
      provide: PG_POOL,
      useFactory: () => {
        const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
        // An idle connection dropped by the server must not crash the process; the pool opens a new one.
        pool.on('error', (e) => console.error('pg pool error', e.message));
        return pool;
      },
    },
    PoolShutdown,
  ],
  exports: [PG_POOL],
})
export class DbModule {}
