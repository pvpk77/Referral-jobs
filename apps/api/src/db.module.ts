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
    { provide: PG_POOL, useFactory: () => new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20 }) },
    PoolShutdown,
  ],
  exports: [PG_POOL],
})
export class DbModule {}
