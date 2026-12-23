import type { Row } from '../data';

const ACTIVE_QUEUE_STATUSES = new Set(['WAITING', 'CALLED', 'IN_CONSULTATION', 'SKIPPED']);

// Exact searches and staff with multiple roles can also see unassigned worklist entries.
export function assignedVisits(rows: Row[]) {
  return rows.filter((row) => row.assigned === true || row.assigned === 1);
}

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

/** Summarize a doctor's queue counts and active rows for the Doctor dashboard. */
export function summarizeDoctorQueue(rows: Row[]) {
  let waiting = 0;
  let called = 0;
  let inConsultation = 0;
  let completed = 0;
  let skipped = 0;
  let nextWaiting: Row | undefined;

  for (const r of rows) {
    const status = String(r.status || '').toUpperCase();
    if (status === 'WAITING') {
      waiting += 1;
      if (!nextWaiting) nextWaiting = r;
    } else if (status === 'CALLED') {
      waiting += 1;
      called += 1;
    } else if (status === 'IN_CONSULTATION') {
      inConsultation += 1;
    } else if (status === 'COMPLETED') {
      completed += 1;
    } else if (status === 'SKIPPED') {
      skipped += 1;
    }
  }

  return {
    active: activeQueueRows(rows),
    waiting,
    called,
    inConsultation,
    completed,
    skipped,
    nextWaiting,
  };
}
