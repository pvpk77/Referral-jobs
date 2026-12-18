import { Global, Module } from '@nestjs/common';
import pg from 'pg';

export const PG_POOL = 'PG_POOL';

@Global()
@Module({
  providers: [{
    provide: PG_POOL,
    useFactory: () => new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20 }),
  }],
  exports: [PG_POOL],
})
export class DbModule {}
