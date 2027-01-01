import type { Row } from '../data';

async function saveBatchItems(
  rawValues: unknown,
  fieldKey: string,
  emptyError: string,
  itemNoun: string,
  sendItem: (value: string) => Promise<Row>,
  revise: (patch: Row) => void,
): Promise<number> {
  const items = [...new Set<string>(Array.isArray(rawValues) ? rawValues : [])];
  if (!items.length) throw Error(emptyError);
  for (const [index, item] of items.entries()) {
    try {
      await sendItem(item);
    } catch (error) {
      revise({ [fieldKey]: items.slice(index) });
      const detail = error instanceof Error ? error.message : 'Request failed.';
      throw Error(
        `${index} of ${items.length} ${itemNoun} confirmed. Check the remaining ${itemNoun} before retrying. ${detail}`,
      );
    }
  }
  return items.length;
}

// The API commits one employee per request. Never resubmit a confirmed assignment on retry.
export async function saveShiftAssignments(
  { employee_ids, ...shift }: Row,
  send: (assignment: Row) => Promise<Row>,
  revise: (patch: Row) => void,
) {
  const assigned_count = await saveBatchItems(
    employee_ids,
    'employee_ids',
    'Select at least one employee.',
    'assignments',
    (employee_id) => send({ ...shift, employee_id }),
    revise,
  );
  return { assigned_count };
}

// Submit one clinical credential privilege per API request without resubmitting confirmed ones on retry.
export async function saveClinicalCredentials(
  { privileges, ...credential }: Row,
  send: (payload: Row) => Promise<Row>,
  revise: (patch: Row) => void,
) {
  const submitted_count = await saveBatchItems(
    privileges,
    'privileges',
    'Select at least one privilege.',
    'credentials',
    (privilege) => send({ ...credential, privilege }),
    revise,
  );
  return { submitted_count };
}
