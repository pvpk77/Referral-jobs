import Fastify from 'fastify';

const app = Fastify({ logger: true });

app.get('/health', async () => ({ ok: true, app: 'tracker' }));

// Redirect and view counting arrive in a later step: lookup link code, dedupe visitor, count, redirect.
app.get<{ Params: { code: string } }>('/r/:code', async (_req, reply) => reply.code(501).send({ error: 'not implemented' }));

await app.listen({ port: Number(process.env.PORT ?? 4100), host: '0.0.0.0' });
