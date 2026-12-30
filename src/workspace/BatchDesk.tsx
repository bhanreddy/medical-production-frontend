import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { api, day, isDay, money, msg, read, useDelay, useJob, type Row } from './data';
import { Act, Dialog, Field, Fields, Line, Panel, Problem, Tabs, T, type Spec } from './ui';
import { MedicineSearch } from './MedicineSearch';

const bases = ['Rate per strip', 'Invoice subtotal', 'Final paid'];
const rupees = (p: number) => money(p / 100);
function Receipt({ batch, close }: { batch?: Row; close: () => void }) {
  const [product, pick] = useState<Row | undefined>(
    batch ? { id: batch.medicine, name: batch.name } : undefined,
  );
  const [key] = useState(randomUUID);
  const [v, set] = useState<Row>({
    basis: bases[0],
    quantity: '1',
    free: '0',
    discount: '0',
    pack: batch?.pack || '',
    mrp: batch?.mrp || '',
    markup: batch?.pricing?.markup ?? '10',
    gst: String(batch?.gst ?? 5),
    batch: batch?.batch,
    expiry: batch?.expiry,
  });
  const job = useJob();
  const unit = Number(v.pack) === 1 ? 'unit' : 'strip';
  const input = {
    cost_basis: ['RATE', 'SUBTOTAL', 'PAID'][bases.indexOf(v.basis)],
    quantity: Number(v.quantity),
    free_quantity: Number(v.free),
    purchase_price: Number(v.amount),
    gst_rate: Number(v.gst),
    discount: Number(v.discount),
    original_rate: v.original && v.basis === bases[2] ? Number(v.original) : undefined,
  };
  const delayed = useDelay(JSON.stringify(input));
  const calc = useQuery({
    queryKey: ['purchase-preview', delayed],
    gcTime: 0,
    retry: false,
    queryFn: async () => (await api.post('/counter/purchase-preview', JSON.parse(delayed))).data.data as Row,
    enabled: !!JSON.parse(delayed).purchase_price,
  });
  const result = delayed === JSON.stringify(input) && input.purchase_price ? calc.data : null;
  function save() {
    return job.run(
      async () => {
        if (
          !product ||
          !v.batch?.trim() ||
          !isDay(v.expiry) ||
          v.expiry < day() ||
          !result ||
          !Number.isInteger(Number(v.pack)) ||
          Number(v.pack) < 1 ||
          v.markup == null ||
          !String(v.markup).trim()
        )
          throw Error('Check the medicine, batch, expiry, units and invoice amounts.');
        await api.post('/purchases', {
          invoice_date: day(),
          invoice_number: v.invoice || 'BATCH-' + key,
          _local_id: key,
          items: [
            {
              ...input,
              medicine_id: product.id,
              batch_number: v.batch.trim(),
              expiry_date: v.expiry,
              markup: Number(v.markup),
              mrp: Number(v.mrp),
              ...(unit === 'strip'
                ? { pack_unit: 'STRIP', strip_size: Number(v.pack) }
                : { pack_unit: 'UNIT' }),
            },
          ],
        });
      },
      'Stock received',
      close,
    );
  }
  return (
    <>
      {!product ? (
        <MedicineSearch
          onPick={(r) => {
            pick(r.product);
            set({
              ...v,
              gst: String(r.product.gst_rate),
              pack: (r.product as Row).strip_size > 1 ? (r.product as Row).strip_size : '',
            });
          }}
        />
      ) : (
        <T bold>
          {product.name} {batch ? '· ' + batch.batch + ' · ' + batch.pack + ' per ' + unit : ''}
        </T>
      )}
      {!batch && (
        <Fields
          columns={2}
          values={v}
          set={set}
          spec={[
            ['batch', 'Batch number'],
            ['expiry', 'Expiry', 'date'],
            ['pack', 'Tablets per strip', 'number'],
          ]}
        />
      )}
      <Fields
        columns={2}
        values={v}
        set={set}
        spec={[
          ['invoice', 'Supplier invoice'],
          ['quantity', 'Billed ' + unit + 's', 'number'],
          ['free', 'Free ' + unit + 's', 'number'],
          ['discount', 'Supplier discount %', 'number'],
          ['gst', 'Purchase GST %', '', ['0', '5', '12', '18', '28']],
        ]}
      />
      <Tabs items={bases} value={v.basis} onChange={(basis) => set({ ...v, basis, amount: '' })} />
      <T muted size={12}>
        {v.basis === bases[2]
          ? 'Amount for this batch after discount, including GST.'
          : 'Before supplier discount and GST. Enter only this batch.'}
      </T>
      <Fields
        values={v}
        set={set}
        columns={2}
        spec={[
          ['amount', v.basis + ' (₹)', 'number'],
          ...(v.basis === bases[2] ? [['original', 'Original rate if needed', 'number'] as Spec] : []),
          ['mrp', 'MRP per ' + unit, 'number'],
          ['markup', 'Wholesale markup %', 'number'],
        ]}
      />
      {result && (
        <Panel>
          <T>
            {(input.quantity + input.free_quantity) * Number(v.pack || 1)} units · Subtotal{' '}
            {rupees(result.subtotal)} · Paid {rupees(result.paid)}
          </T>
          <T>
            Invoice {money(result.rate)} · Actual cost {money(result.perStrip)} per {unit}
          </T>
          <PricePreview
            rate={result.rate}
            cost={result.perStrip}
            markup={Number(v.markup)}
            pack={Number(v.pack)}
            gst={Number(batch?.gst ?? product?.gst_rate ?? v.gst)}
            mrp={Number(v.mrp)}
          />
        </Panel>
      )}
      <Problem error={job.error || (calc.error ? msg(calc.error) : '')} />
      <Act label="Receive stock" disabled={!result || !product} busy={job.pending} onPress={save} />
    </>
  );
}
function PricePreview({ rate, cost, markup, pack, gst, mrp }: Record<string, number>) {
  if (!(rate > 0 && pack && mrp > 0 && markup >= 0)) return null;
  const suggested = Math.round(rate * (100 + markup)) / 100,
    price = Math.min(mrp, suggested),
    net = Math.round((price * 10000) / (100 + gst)) / 100;
  return (
    <>
      <T bold>
        Retail {money(mrp / pack)} each · Wholesale {money(price)}{' '}
        {price < suggested ? '· capped at MRP' : ''}
      </T>
      <T>
        GST included · Gross profit {money(net - cost)} ·{' '}
        {net ? (((net - cost) * 100) / net).toFixed(2) : '—'}% margin{' '}
        {net < cost ? '· Sale blocked at this cost' : ''}
      </T>
    </>
  );
}
function Manage({ batch: b, close }: { batch: Row; close: () => void }) {
  const [action, choose] = useState('Edit pricing');
  const [v, set] = useState<Row>({
    rate: b.rate ?? '',
    mrp: b.mrp,
    markup: b.pricing?.markup ?? '10',
    quantity: b.quantity,
  });
  const job = useJob(),
    count = action === 'Correct stock',
    delta = Number(v.quantity) - b.quantity;
  const [review, confirm] = useState(false);
  const pack = Number(v.pack || b.pack),
    setup = pack !== b.pack;
  const layer = b.layers.find((l: Row) => l.remaining > 0);
  const cost =
    layer && !b.missing
      ? ((Number(layer.balance) / layer.remaining) * pack) / 100
      : Number(v.opening || (b.suggestedOpening * pack) / b.pack);
  return (
    <>
      <T bold>
        {b.name} · {b.batch} · {b.quantity} units · {b.held} in payment
      </T>
      <Tabs
        items={['Edit pricing', 'Receive stock', 'Correct stock', 'History']}
        value={action}
        onChange={(s) => {
          choose(s);
          confirm(false);
          job.clear();
          set({ ...v, pin: '' });
        }}
      />
      {action === 'Receive stock' ? (
        <Receipt batch={b} close={close} />
      ) : action === 'History' ? (
        <>
          <T bold>FIFO receipts · oldest first</T>
          {b.layers.map((l: Row) => (
            <T key={l.id}>
              {String(l.received_at).slice(0, 10)} · {l.remaining}/{l.units} left · {rupees(l.cost)} cost{' '}
              {l.estimated ? '· estimated' : ''}
            </T>
          ))}
          <T bold>Batch activity</T>
          {b.history.map((a: Row) => (
            <T key={a.id} size={12}>
              {String(a.changed_at).slice(0, 16)} · {a.reason} ·{' '}
              {a.updated.verified_units != null
                ? 'Pack of ' + a.updated.pack + ' · ' + a.updated.verified_units + ' tablets verified'
                : a.updated.count != null
                  ? a.previous.count + ' → ' + a.updated.count
                  : 'Invoice ' +
                    rupees(a.updated.invoice_rate) +
                    ' · ' +
                    (a.updated.markup ?? '—') +
                    '%'}{' '}
              · {a.actor}
            </T>
          ))}
        </>
      ) : (
        <>
          {!count && b.packSetupUnits != null && (
            <>
              <Field
                label="Units per strip"
                value={String(v.pack ?? 1)}
                onChange={(pack) => set({ ...v, pack, rate: '', mrp: '', opening: '', verified: '' })}
              />
              {setup && (
                <>
                  <T>
                    Count individual tablets across all batches of this medicine. Saving sets the product pack
                    size and leaves stock quantities unchanged. Enter prices for the entire strip.
                  </T>
                  <Field
                    label="Verified total tablets"
                    value={String(v.verified || '')}
                    onChange={(verified) => set({ ...v, verified })}
                  />
                </>
              )}
            </>
          )}
          {b.missing > 0 && (
            <T>
              {b.missing} units lack verified cost. Check the original documents. Current recorded estimate{' '}
              {money((b.suggestedOpening * pack) / b.pack)} per pack.
            </T>
          )}
          <Fields
            values={v}
            set={(values) => {
              set(values);
              confirm(false);
            }}
            columns={2}
            spec={[
              ...(count
                ? [['quantity', 'Counted units', 'number'] as Spec]
                : ([
                    ['rate', 'Invoice rate per pack', 'number'],
                    ['mrp', 'Printed MRP per pack', 'number'],
                    ['markup', 'Markup %', 'number'],
                  ] as Spec[])),
              ...((count ? delta > 0 : b.missing > 0)
                ? [['opening', 'Confirm cost per pack', 'number'] as Spec]
                : []),
              ['reason', 'Reason'],
            ]}
          />
          {count ? (
            <T bold>
              {b.quantity} → {v.quantity} units · Change {delta}
            </T>
          ) : (
            <>
              <T>
                Pack of {pack} · Next FIFO cost {money(cost)}
              </T>
              <PricePreview
                rate={Number(v.rate)}
                cost={cost}
                pack={pack}
                gst={b.gst}
                markup={Number(v.markup)}
                mrp={Number(v.mrp)}
              />
              <T muted size={12}>
                Price changes leave quantities and recorded receipt costs unchanged.
              </T>
            </>
          )}
          {count && review && <Fields values={v} set={set} spec={[['pin', 'Supervisor PIN', 'password']]} />}
          <Problem error={job.error} />
          <Act
            label={count ? (review ? 'Approve stock correction' : 'Review correction') : 'Save pricing'}
            busy={job.pending}
            onPress={() => {
              if (count && !review) {
                confirm(true);
                return;
              }
              void job.run(
                async () => {
                  await api.post('/counter/batch', {
                    id: b.id,
                    revision: b.revision,
                    previous: b.quantity,
                    action: count ? 'COUNT' : 'PRICE',
                    reason: v.reason,
                    opening: v.opening ? Number(v.opening) : undefined,
                    ...(count
                      ? { quantity: Number(v.quantity), pin: v.pin }
                      : {
                          rate: Number(v.rate),
                          markup: Number(v.markup),
                          mrp: Number(v.mrp),
                          ...(setup
                            ? { pack, verified_units: v.verified ? Number(v.verified) : undefined }
                            : {}),
                        }),
                  });
                },
                'Batch updated',
                close,
              );
            }}
          />
        </>
      )}
    </>
  );
}
export function BatchDesk({ id, close }: { id: string; close: () => void }) {
  const q = useQuery({
    queryKey: ['batch-desk', id],
    gcTime: 0,
    enabled: id !== 'new',
    queryFn: () => read('/counter/batch/' + id),
  });
  return (
    <Dialog title={id === 'new' ? 'Receive a batch' : 'Manage batch'} close={close} maxWidth={720}>
      {id === 'new' ? (
        <Receipt close={close} />
      ) : q.data ? (
        <Manage batch={q.data} close={close} />
      ) : q.error ? (
        <Problem error={q.error} />
      ) : (
        <T>Loading batch…</T>
      )}
    </Dialog>
  );
}
export function ProfitReport({
  close,
  owner = false,
  branch = '',
  initial,
}: {
  close: () => void;
  owner?: boolean;
  branch?: string;
  initial?: Row;
}) {
  const [range, set] = useState<Row>(initial || { from: day(), to: day() });
  const [filter, search] = useState('');
  const path = owner ? '/owner/reports/batch-profits' : '/counter/profits';
  const q = useQuery({
    queryKey: [path, range],
    enabled: isDay(range.from) && isDay(range.to),
    queryFn: () => read<Row[]>(path, range),
    gcTime: 0,
  });
  const filtered = (q.data || []).filter(
    (r) =>
      (!branch || r.store_id === branch) &&
      [r.name, r.batch_number, r.invoice_number, r.branch]
        .join(' ')
        .toLowerCase()
        .includes(filter.trim().toLowerCase()),
  );
  const sum = (key: string) =>
    filtered.reduce((s, row) => s + Number(row[key]) * (row.is_return ? -1 : 1), 0);
  return (
    <Dialog title="Batch profit" close={close} maxWidth={820}>
      <Fields
        spec={[
          ['from', 'From', 'date'],
          ['to', 'To', 'date'],
        ]}
        columns={2}
        values={range}
        set={set}
      />
      <Field label="Filter by medicine, invoice, branch or batch" value={filter} onChange={search} />
      <Panel>
        <T bold>
          Gross profit {rupees(sum('profit'))} · Margin{' '}
          {sum('net') ? ((sum('profit') * 100) / sum('net')).toFixed(2) + '%' : '—'}
        </T>
        <T>
          Net sales {rupees(sum('net'))} · FIFO cost {rupees(sum('cost'))} · Supplier savings{' '}
          {rupees(sum('benefit'))}
        </T>
        <T>
          Retail {rupees(sum('total') - sum('wholesale'))} · Wholesale {rupees(sum('wholesale'))} including
          GST
        </T>
      </Panel>
      <T muted>Includes invoices with saved costs. Returns reduce totals.</T>
      <Problem error={q.error} />
      {q.isFetching && <T>Loading…</T>}
      {q.data && !filtered.length && <T>No invoices in this selection.</T>}
      {filtered.map((r, i) => (
        <Panel key={i}>
          <Line>
            <T bold>
              {owner ? r.branch + ' · ' : ''}
              {r.invoice_number} · {r.name} · {r.batch_number} × {r.quantity}
            </T>
            <T>
              {r.is_return ? 'Return · ' : ''}
              {r.mode}
            </T>
          </Line>
          <T>
            {r.estimated ? 'Estimated cost' : 'FIFO cost'} {rupees(r.cost)} · Sold {rupees(r.total)} · Profit{' '}
            {rupees(r.profit)} · {Number(r.net) ? ((r.profit * 100) / r.net).toFixed(2) : '—'}%
          </T>
          {r.authorizing_user_id && (
            <T>
              Approved {rupees(r.automatic)} → {rupees(r.total)} · {r.reason} · {r.authorizing_user_id}
            </T>
          )}
        </Panel>
      ))}
    </Dialog>
  );
}
