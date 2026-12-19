import { randomUUID } from 'expo-crypto';
import { useState } from 'react';
import { Act, Col, Field, Line, Panel, Problem, T, go } from './ui';
import { api, useGet, useJob, type Row } from './data';

export function SupplierOrders() {
  const [open, toggle] = useState(false);
  const [selection, select] = useState<Record<string, { supplier_id: string; quantity: string }>>({});
  const [request, change] = useState('');
  const workspace = useGet('/shortbook/workspace', undefined, open);
  const orders = useGet<Row[]>('/shortbook/order-drafts', undefined, open);
  const job = useJob();
  const candidates: Row[] = workspace.data?.candidates || [];
  const lines = candidates
    .filter((c) => selection[c.medicineId]?.quantity)
    .map((c) => ({
      medicine_id: c.medicineId,
      supplier_id: selection[c.medicineId].supplier_id,
      quantity: Number(selection[c.medicineId].quantity),
    }));
  const send = () =>
    job.run(async () => {
      if (
        !lines.length ||
        lines.some((l) => !l.supplier_id || !Number.isInteger(l.quantity) || l.quantity < 1)
      )
        throw Error('Choose a supplier and a whole quantity for each selected product.');
      await api.post('/shortbook/draft-orders', { request_id: request, lines });
      select({});
    }, 'Supplier drafts saved');
  return (
    <Panel>
      <Line>
        <Act label={open ? 'Hide supplier orders' : 'Supplier orders'} onPress={() => toggle(!open)} />
        {open && <T muted>One draft per supplier. Messages stay unsent.</T>}
      </Line>
      {open && (
        <>
          <Problem error={job.error || workspace.error || orders.error} />
          {candidates
            .filter((c) => c.recommendedQuantity > 0)
            .map((c) => {
              const id = c.medicineId;
              const item = selection[id] || { supplier_id: c.supplierId, quantity: '' };
              const update = (next: typeof item) => {
                change(randomUUID());
                select((prev) => ({ ...prev, [id]: next }));
              };
              return (
                <Col key={id}>
                  <T bold>
                    {c.medicineName} · Suggested {c.recommendedQuantity} · Incoming {c.incomingStock}
                  </T>
                  <Line>
                    <Field
                      label="Order quantity"
                      number
                      value={item.quantity}
                      onChange={(quantity) => update({ ...item, quantity })}
                    />
                    {(workspace.data?.suppliers || []).map((s: Row) => (
                      <Act
                        key={s.id}
                        compact
                        label={s.name}
                        kind={s.id === item.supplier_id ? 'solid' : 'outline'}
                        onPress={() => update({ ...item, supplier_id: s.id })}
                      />
                    ))}
                  </Line>
                </Col>
              );
            })}
          <Act label="Save supplier drafts" disabled={!lines.length} busy={job.pending} onPress={send} />
          {orders.data?.map((order) => (
            <Col key={order.id}>
              <T bold>
                {order.po_number} · {order.supplier_name} · {order.status}
              </T>
              {['DRAFT', 'SENT', 'PARTIAL'].includes(order.status) && (
                <>
                  <T muted>{order.body}</T>
                  <Act label="Receive stock" onPress={() => go('/purchases/new?order=' + order.id)} />
                </>
              )}
            </Col>
          ))}
        </>
      )}
    </Panel>
  );
}
