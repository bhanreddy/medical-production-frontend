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
  const [rates, setRates] = useState<Record<string, string>>({});
  const [orderId, dispatch] = useState(''),
    [proof, setProof] = useState('');
  const matches = useGet<Row[]>('/trade/matches', undefined, open);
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
                    {c.medicineName} · Suggested {c.recommendedQuantity} · Incoming {c.incomingStock} · Missed{' '}
                    {c.lost} · Multiple {c.multiple}
                  </T>
                  {c.quotes.map((q: Row) => (
                    <T key={q.supplier_id} muted>
                      {workspace.data?.suppliers.find((s: Row) => s.id === q.supplier_id)?.name} · ₹{q.price}{' '}
                      · {q.fill === null ? 'No delivery history' : Math.round(q.fill * 100) + '% filled'}
                    </T>
                  ))}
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
                  {JSON.parse(order.lines_json).map((l: Row) => (
                    <T key={l.product_id}>
                      {l.product_name} · {l.qty_ordered - l.qty_received} remaining ·{' '}
                      {l.expected_rate != null ? '₹' + l.expected_rate : 'Rate pending'}
                    </T>
                  ))}
                  {order.status === 'DRAFT' &&
                    (orderId === order.id ? (
                      <Line>
                        {JSON.parse(order.lines_json).map((l: Row) => (
                          <Field
                            key={l.product_id}
                            label={'Agreed unit rate · ' + l.product_name}
                            number
                            value={rates[l.product_id] ?? String(l.expected_rate ?? '')}
                            onChange={(rate) => setRates({ ...rates, [l.product_id]: rate })}
                          />
                        ))}
                        <Field label="Supplier dispatch reference" value={proof} onChange={setProof} />
                        <Act
                          label="Confirm sent"
                          disabled={!proof.trim()}
                          busy={job.pending}
                          onPress={() =>
                            job.run(
                              () =>
                                api.post('/trade/dispatch', {
                                  order: order.id,
                                  reference: proof,
                                  rates: Object.fromEntries(
                                    Object.entries(rates).map(([id, v]) => [id, Number(v)]),
                                  ),
                                }),
                              'Dispatch recorded',
                              () => dispatch(''),
                            )
                          }
                        />
                      </Line>
                    ) : (
                      <Act
                        label="Record dispatch"
                        kind="outline"
                        onPress={() => {
                          dispatch(order.id);
                          setRates({});
                          setProof('');
                        }}
                      />
                    ))}
                  <Act label="Receive stock" onPress={() => go('/purchases/new?order=' + order.id)} />
                </>
              )}
            </Col>
          ))}
          <Problem error={matches.error} />
          {matches.data?.map((m) => (
            <Col key={m.id}>
              <T bold>
                {m.po_number} · {m.invoice_number} · {m.status}
              </T>
              <T>
                Dispatch {m.reference || 'unrecorded'} · Payable ₹
                {(Number(m.net_amount) - Number(m.paid_amount)).toFixed(2)} · {m.payment_status}
              </T>
              {!!m.reason && <T>Approved · {m.reason}</T>}
            </Col>
          ))}
        </>
      )}
    </Panel>
  );
}
