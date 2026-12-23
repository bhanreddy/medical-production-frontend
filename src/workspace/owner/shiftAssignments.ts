import type { Row } from '../data';

// The API commits one employee per request. Never resubmit a confirmed assignment on retry.
export async function saveShiftAssignments(
  { employee_ids, ...shift }: Row,
  send: (assignment: Row) => Promise<Row>,
  revise: (patch: Row) => void,
) {
  const ids = [...new Set<string>(employee_ids)];
  if (!ids.length) throw Error('Select at least one employee.');
  for (const [index, employee_id] of ids.entries()) {
    try {
      await send({ ...shift, employee_id });
    } catch (error) {
      revise({ employee_ids: ids.slice(index) });
      const detail = error instanceof Error ? error.message : 'Request failed.';
      throw Error(
        `${index} of ${ids.length} assignments confirmed. Check the remaining assignments before retrying. ${detail}`,
      );
    }
  }
  return { assigned_count: ids.length };
}
