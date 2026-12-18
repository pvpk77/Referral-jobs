import pg from 'pg';
import { buildTracker } from './server.js';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
pool.on('error', (e) => console.error('pg pool error', e.message));
const app = buildTracker(pool);
await app.listen({ port: Number(process.env.PORT ?? 4100), host: '0.0.0.0' });
