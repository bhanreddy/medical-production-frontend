import { ApprovalPin } from './ApprovalPin';
import { ProfitReport } from '../BatchDesk';
import { useState } from 'react';
import { Act, Dialog, Field, Line, Panel, Problem, Status, T, Tabs, Table } from '../ui';
import { api, day, money, type Row, useJob } from '../data';
import { csv } from '../files';
import { useResource } from './api';
export function TradeReport() {
  const [profits, showProfits] = useState(false);
  const [from, start] = useState(day().slice(0, 8) + '01'),
    [to, end] = useState(day()),
    [branch, choose] = useState(''),
    [tab, filter] = useState('Exceptions'),
    [doc, open] = useState<Row>(),
    [kind, set] = useState('IRP'),
    [profile, select] = useState('');
  const job = useJob(),
    q = useResource('/owner/reports/trade', { from, to });
  const docs: Row[] = q.data?.docs || [],
    lots: Row[] = q.data?.batches || [],
    payments: Row[] = q.data?.payments || [];
  const selected = docs.filter((r) => !branch || r.store_id === branch),
    risk = lots.filter((r) => !branch || r.store_id === branch);
  function download() {
    const rows: unknown[][] = [
      [
        'Branch',
        'Document',
        'Original',
        'Date',
        'Medicine',
        'HSN',
        'Batch',
        'Units',
        'Rate %',
        'Taxable',
        'GST',
        'Gross',
        'Check',
        'References',
      ],
    ];
    for (const d of selected)
      for (const i of d.items || []) {
        const sign = d.is_return ? -1 : 1;
        rows.push([
          d.branch,
          d.invoice_number,
          d.original_invoice,
          d.created_at,
          i.name,
          i.hsn,
          i.batch,
          sign * i.quantity,
          i.rate,
          sign * i.taxable,
          sign * i.gst,
          sign * i.gross,
          d.issue,
          d.filings,
        ]);
      }
    return csv('GST-' + from + '-' + to, rows);
  }
  return (
    <>
      <Line>
        <Field label="From date" value={from} onChange={start} />
        <Field label="Through date" value={to} onChange={end} />
        <ApprovalPin />
        <Act label="Batch profit" kind="outline" onPress={() => showProfits(true)} />
        <Act
          label="Accountant CSV"
          disabled={!selected.length}
          busy={job.pending}
          onPress={() => job.run(download)}
        />
      </Line>
      {profits && (
        <ProfitReport owner branch={branch} initial={{ from, to }} close={() => showProfits(false)} />
      )}
      <Status query={q}>
        <Line>
          <Act label="All branches" kind={branch ? 'outline' : 'solid'} onPress={() => choose('')} />
          {[
            ...new Map(
              [...docs, ...lots, ...payments, ...(q.data?.holds || [])].map((r) => [r.store_id, r.branch]),
            ).entries(),
          ].map(([id, name]) => (
            <Act
              key={id}
              label={name}
              kind={branch === id ? 'solid' : 'outline'}
              onPress={() => choose(id)}
            />
          ))}
        </Line>
        <Panel>
          <T bold>
            Discounts {money(selected.reduce((n, d) => n + Number(d.discount || 0), 0))} · Returns{' '}
            {money(selected.reduce((n, d) => n + (d.is_return ? Number(d.net_amount) : 0), 0))} · Current
            expiry exposure {money(risk.reduce((n, r) => n + Number(r.value), 0))}
          </T>
          <T>
            {selected.filter((d) => d.issue).length} GST exceptions · {risk.length} lots expired or due in 90
            days
          </T>
        </Panel>
        <Tabs items={['Exceptions', 'Invoices', 'Expiry']} value={tab} onChange={filter} />
        {tab === 'Exceptions' &&
          payments
            .filter((r) => !branch || r.store_id === branch)
            .map((r) => (
              <Panel key={r.id}>
                <T bold>
                  {r.branch} · {r.issue} · {money(Number(r.amount_paise) / 100)}
                </T>
                <T>
                  UPI · {r.payment_id || r.qr_id || r.id} · {new Date(r.created_at).toLocaleString()}
                </T>
                <T muted>
                  Open Billing at the originating counter and check provider status before collecting again.
                </T>
              </Panel>
            ))}
        {tab === 'Exceptions' &&
          q.data?.holds
            .filter((h: Row) => !branch || h.store_id === branch)
            .map((h: Row) => (
              <Panel key={h.id}>
                <T bold>
                  {h.branch} · Review supplier invoice {h.invoice}
                </T>
                {h.differences.map((d: Row, i: number) => (
                  <T key={i}>
                    {d.batch} · {money(d.expected)} ordered · {money(d.billed)} billed
                  </T>
                ))}
              </Panel>
            ))}
        {tab === 'Expiry' ? (
          <Table
            data={risk}
            columns={[
              ['Branch', (r) => r.branch],
              ['Product', (r) => r.name],
              ['Batch', (r) => r.batch_number],
              ['Expiry', (r) => String(r.expiry_date).slice(0, 10)],
              ['Remaining', (r) => r.quantity_remaining],
              ['Cost', (r) => money(r.value)],
              ['Claim', (r) => r.status || 'Unassigned'],
            ]}
          />
        ) : (
          <Table
            data={selected.filter((d) => tab === 'Invoices' || d.issue)}
            columns={[
              ['Branch', (r) => r.branch],
              ['Invoice', (r) => r.invoice_number],
              ['Total', (r) => money(r.net_amount)],
              ['Check', (r) => r.issue || 'Matched'],
              [
                'Detail',
                (r) => (
                  <Act
                    label="Inspect invoice"
                    compact
                    onPress={() => {
                      open(r);
                      select('');
                      job.clear();
                    }}
                  />
                ),
              ],
            ]}
          />
        )}
      </Status>
      <Dialog title="Invoice reconciliation" open={!!doc} close={() => open(undefined)}>
        {!!doc?.refund_reference && <T>Recorded refund · {doc.refund_reference}</T>}
        <T bold>
          {doc?.invoice_number} · {doc?.branch} · {doc?.original_invoice}
        </T>
        <T>
          Recorded GST {money(doc?.gst_amount)} · Calculated GST {money(doc?.computed)}
        </T>
        {doc?.items?.map((i: Row, n: number) => (
          <T key={n}>
            {i.name} · {i.batch} · {i.quantity} units · {i.rate}% · {money(i.gross)}
          </T>
        ))}
        <T>{doc?.filings}</T>
        {q.data?.enabled && (
          <>
            <Tabs items={['IRP', 'EWAY']} value={kind} onChange={set} />
            <Field label="Approved provider profile reference" value={profile} onChange={select} />
            <Act
              label={'Submit to ' + kind}
              disabled={!profile.trim() || !!doc?.issue}
              busy={job.pending}
              onPress={() =>
                job.run(
                  () => api.post('/owner/reports/trade', { sale: doc?.id, kind, profile }),
                  'Reference confirmed',
                  () => open(undefined),
                )
              }
            />
          </>
        )}
        <Problem error={job.error} />
      </Dialog>
    </>
  );
}
