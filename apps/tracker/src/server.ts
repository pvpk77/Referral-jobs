import Fastify from 'fastify';
import pg from 'pg';
import { recordClick } from '@rj/core';

/** The click endpoint. Kept tiny and separate so a burst of visitors cannot slow the dashboards. */
export function buildTracker(pool: pg.Pool) {
  const app = Fastify({ logger: process.env.NODE_ENV !== 'test', trustProxy: true });

  app.get('/health', async () => ({ ok: true, app: 'tracker' }));

  app.get<{ Params: { code: string } }>('/r/:code', async (req, reply) => {
    const country = (req.headers['cf-ipcountry'] as string | undefined) ?? null;
    try {
      const res = await recordClick(pool, req.params.code, {
        ip: req.ip, userAgent: String(req.headers['user-agent'] ?? ''), country: country === 'XX' ? null : country,
      });
      if (!res) return reply.code(404).type('text/plain').send('Link not found');
      reply.header('cache-control', 'no-store').header('referrer-policy', 'no-referrer');
      if (!/^https?:\/\//i.test(res.targetUrl)) return reply.code(404).type('text/plain').send('Link not found');
      return reply.redirect(res.targetUrl, 302);
    } catch (err) {
      req.log.error(err);
      return reply.code(503).type('text/plain').send('Please try again in a moment');
    }
  });
  return app;
}
