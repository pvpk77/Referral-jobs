import type { PoolClient } from 'pg';

export interface AuditInput {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
}

export async function writeAudit(c: PoolClient, a: AuditInput): Promise<void> {
  await c.query(
    `insert into audit_log (actor_id, action, entity, entity_id, before, after, reason)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [a.actorId, a.action, a.entity, a.entityId ?? null,
     a.before === undefined ? null : JSON.stringify(a.before),
     a.after === undefined ? null : JSON.stringify(a.after), a.reason ?? null],
  );
}
