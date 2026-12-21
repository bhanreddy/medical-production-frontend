import type { Row } from '../data';

const ACTIVE_QUEUE_STATUSES = new Set(['WAITING', 'CALLED', 'IN_CONSULTATION', 'SKIPPED']);

/** Format wait time in whole minutes for live queue rows. */
export function withWaitDisplay(rows: Row[]): Row[] {
  return rows.map((r) => ({
    ...r,
    wait_display: `${Math.floor((r.waiting_duration_seconds || 0) / 60)}m`,
  }));
}

/** Return only patients currently holding an active slot in the live queue. */
export function activeQueueRows(rows: Row[]): Row[] {
  return withWaitDisplay(rows.filter((r) => ACTIVE_QUEUE_STATUSES.has(String(r.status || '').toUpperCase())));
}
