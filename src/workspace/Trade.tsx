import { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { api, read, useGet, useJob, usePages, money, day, type Row } from './data';
import { Page, Panel, Line, Field, Fields, Act, T, Problem, Status, Dialog, Tabs, Table, go } from './ui';
import { MedicineSearch } from './MedicineSearch';
import { pick } from './files';
import { useShopAction } from './work/context';

export async function capture(supplier = '') {
  const file = await pick([
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'text/csv',
    'application/pdf',
    'image/png',
    'image/jpeg',
  ]);
  if (!file) return;
  if ((file.size || 0) > 6 * 1024 * 1024) throw Error('Choose a file up to 6 MB.');
  const data = new FormData();
  if (supplier) data.append('supplier', supplier);
  data.append(
    'file',
    file.file ||
      ({ uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' } as any),
  );
  return {
    ...(
      await api.post('/trade/capture', data, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 65000,
      })
    ).data.data,
    filename: file.name,
  };
}
export function Catalogue() {
  const [v, set] = useState<Row>({}),
    [file, change] = useState<Row>(),
    [result, preview] = useState<Row[]>([]),
    job = useJob();
  const [tab, select] = useState('Product'),
    supplier = useShopAction('medical.procurement.manage');
  const vendors = usePages('/suppliers', undefined, tab === 'Supplier codes');
  const fields = ['Product', ...(supplier ? ['Supplier codes'] : []), 'Opening stock'];
  const load = async (id: string) => {
    const p = await read('/trade/product/' + id);
    set({
      id,
      cold: !!p.cold_chain_required,
      alreadyCold: !!p.cold_chain_required,
      brand: p.brand_name || p.name,
      salt: p.generic_name,
      strength: p.strength,
      form: p.dosage_form,
      barcode: p.barcode,
      strip: String(p.strip_size),
      box: String(p.box_strips),
      multiple: String(p.order_multiple),
      name: p.name,
    });
  };
  function reconcile(post: boolean) {
    return job.run(
      async () => {
        const res = await api.post('/trade/opening', { hash: file?.hash, lines: file?.lines, post });
        preview(res.data.data);
        if (post) {
          change(undefined);
          preview([]);
        }
      },
      post ? 'Opening balances posted' : 'Review opening balances',
    );
  }
  return (
    <Page title="Product catalogue" subtitle="Product identity, distributor codes and opening balances">
      <Tabs
        items={fields}
        value={tab}
        onChange={(v) => {
          job.clear();
          select(v);
        }}
      />
      <Problem error={job.error} />
      {tab !== 'Opening stock' ? (
        <Panel>
          <MedicineSearch onPick={(r) => job.run(() => load(r.product.id))} />
          <Line>
            <Act label="New medicine" kind="outline" onPress={() => go('/inventory/add')} />
            {v.id && <T bold>{v.name}</T>}
          </Line>
          {v.id &&
            (tab === 'Product' ? (
              <>
                <Fields
                  columns={3}
                  spec={[
                    ['brand', 'Brand'],
                    ['salt', 'Salt'],
                    ['strength', 'Strength'],
                    ['form', 'Dosage form'],
                    ['barcode', 'Product barcode'],
                    ['strip', 'Tablets per strip', 'number'],
                    ['box', 'Strips per box', 'number'],
                    ['multiple', 'Order multiple in base units', 'number'],
                  ]}
                  values={v}
                  set={set}
                />
                <T muted>
                  Use 1 for unpackaged stock. With strip sizing enabled, all stock and bill quantities are
                  tablets. Enter purchase rates and MRP per selected pack.
                </T>
                <Act
                  kind={v.cold ? 'solid' : 'outline'}
                  label={v.cold ? 'Cold chain required' : 'Require cold chain'}
                  disabled={v.alreadyCold}
                  onPress={() => set({ ...v, cold: !v.cold })}
                />
                {v.cold && !v.alreadyCold && (
                  <T bold>
                    Saving will hold all stocked lots for receiving checks. This cannot be turned off here.
                  </T>
                )}
                <Act
                  label="Save product"
                  busy={job.pending}
                  onPress={() =>
                    job.run(
                      () =>
                        api.post('/trade/product', {
                          ...v,
                          strip: Number(v.strip),
                          box: Number(v.box),
                          multiple: Number(v.multiple),
                        }),
                      'Product saved',
                      () => set({}),
                    )
                  }
                />
              </>
            ) : (
              <>
                <Line>
                  {vendors.data?.map((s) => (
                    <Act
                      compact
                      key={s.id}
                      label={s.name}
                      kind={v.supplier === s.id ? 'solid' : 'outline'}
                      onPress={() => set({ ...v, supplier: s.id })}
                    />
                  ))}
                </Line>
                <Field
                  label="Distributor item code"
                  value={v.code || ''}
                  onChange={(code) => set({ ...v, code })}
                />
                <Act
                  label="Map supplier code"
                  disabled={!v.supplier || !v.code}
                  busy={job.pending}
                  onPress={() =>
                    job.run(
                      () => api.post('/trade/alias', { medicine: v.id, supplier: v.supplier, code: v.code }),
                      'Supplier code saved',
                      () => set({ ...v, code: '' }),
                    )
                  }
                />
              </>
            ))}
        </Panel>
      ) : (
        <Panel>
          <T>
            Import new lots only. Use medicine_name, batch_number, expiry_date (YYYY-MM-DD), quantity,
            purchase_price, mrp, gst_rate and optional pack_unit. Reconcile existing lots with a stocktake.
          </T>
          <Act
            label="Choose opening file"
            busy={job.pending}
            onPress={() =>
              job.run(async () => {
                const f = await capture();
                if (!f) return;
                preview([]);
                change(undefined);
                if (f.ocr || f.lines.some((l: Row) => !l.medicineId || l.issues.length))
                  throw Error(
                    'Use a clean spreadsheet with unique products, exact GST and no free or discounted lines. Correct flagged rows before opening.',
                  );
                change(f);
              })
            }
          />
          {file && <T>{file.lines.length} lines selected</T>}
          {file && !result.length && (
            <Act label="Preview opening balances" busy={job.pending} onPress={() => reconcile(false)} />
          )}
          {!!result.length && (
            <>
              <Table
                data={result}
                columns={[
                  ['Product', (r) => r.name],
                  ['Batch', (r) => r.batch],
                  ['Units', (r) => r.units],
                  ['Value', (r) => money(r.value)],
                  ['Check', (r) => (r.conflict ? 'Already stocked' : 'New lot')],
                ]}
              />
              <T bold>
                {result.reduce((n, r) => n + r.units, 0)} units ·{' '}
                {money(result.reduce((n, r) => n + r.value, 0))}
              </T>
              <Act
                label="Post opening balances"
                disabled={result.some((r) => r.conflict)}
                busy={job.pending}
                onPress={() => reconcile(true)}
              />
            </>
          )}
        </Panel>
      )}
    </Page>
  );
}
export function Recovery() {
  const data = useGet('/trade/expiry'),
    job = useJob(),
    transfer = useShopAction('medical.transfer');
  const [action, choose] = useState(''),
    [r, set] = useState<Row>({}),
    [v, change] = useState<Row>({});
  function open(kind: string, row: Row) {
    job.clear();
    set(row);
    change({ quantity: String(row.quantity_remaining || 1), due: day() });
    choose(kind);
  }
  function save() {
    return job.run(
      async () => {
        if (action === 'Assign to me')
          await api.post('/trade/claim', { ...v, batch: r.id, quantity: Number(v.quantity) });
        else if (action === 'Request transfer')
          await api.post('/trade/redirect', {
            destination: r.destination,
            batch: r.id,
            quantity: Number(v.quantity),
          });
        else
          await api.post(
            '/trade/claim/' + r.id,
            action === 'Record dispatch'
              ? { action: 'send', ...v }
              : action === 'Cancel claim'
                ? { action: 'cancel' }
                : { action: 'settle', ref: v.ref, paise: Math.round(Number(v.credit) * 100) },
          );
      },
      action === 'Request transfer' ? 'Transfer requested. Check the exact lot at picking.' : 'Claim updated',
      () => choose(''),
    );
  }
  return (
    <Page title="Expiry recovery" subtitle="180-day window · Check return terms before assigning a lot">
      <Status query={data}>
        {data.data?.claims?.map((c: Row) => (
          <Panel key={c.id}>
            <T bold>
              {c.name} · {c.batch_number} · {c.status}
            </T>
            <T>
              {c.quantity} units · {c.full_name} · Due {String(c.due_date).slice(0, 10)} ·{' '}
              {c.supplier_authorization}
            </T>
            {c.debit_note && (
              <T>
                Debit note {c.debit_note} · Dispatch {c.evidence}
              </T>
            )}
            {c.credit_ref && (
              <T>
                Statement {c.credit_ref} · {money(c.credit_paise / 100)}
              </T>
            )}
            <Line>
              {c.status === 'ASSIGNED' && (
                <>
                  <Act label="Record dispatch" onPress={() => open('Record dispatch', c)} />
                  <Act label="Cancel claim" kind="outline" onPress={() => open('Cancel claim', c)} />
                </>
              )}
              {c.status === 'DISPATCHED' && (
                <Act label="Match statement credit" onPress={() => open('Match statement credit', c)} />
              )}
            </Line>
          </Panel>
        ))}
        <T bold>Stock at risk</T>
        {!data.data?.batches.length && <T muted>No lots in this window.</T>}
        {data.data?.batches.map((b: Row) => (
          <Panel key={b.id}>
            <T bold>
              {b.name} · {b.batch_number}
            </T>
            <T>
              {b.expiry} · {b.quantity_remaining} units · {b.supplier || 'No supplier linked'}
            </T>
            <Line>
              {b.supplier_id &&
                !data.data?.claims.some((c: Row) => c.batch_id === b.id && c.status === 'ASSIGNED') && (
                  <Act label="Assign to me" onPress={() => open('Assign to me', b)} />
                )}
              {transfer &&
                b.expiry >= data.data?.today &&
                b.demand?.map((d: Row) => (
                  <Act
                    key={d.id}
                    kind="outline"
                    label={'Transfer to ' + d.name + ' · ' + d.sold + ' sold in 30 days'}
                    onPress={() => open('Request transfer', { ...b, destination: d.id })}
                  />
                ))}
            </Line>
          </Panel>
        ))}
      </Status>
      <Dialog open={!!action} title={action} close={() => choose('')}>
        <T bold>
          {r.name} · {r.batch_number}
        </T>
        {action === 'Assign to me' ? (
          <Fields
            values={v}
            set={change}
            spec={[
              ['quantity', 'Claim units', 'number'],
              ['due', 'Action deadline', 'date'],
              ['until', 'Supplier accepts through', 'date'],
              ['authorization', 'Supplier authorization'],
            ]}
          />
        ) : action === 'Request transfer' ? (
          <Fields values={v} set={change} spec={[['quantity', 'Transfer units', 'number']]} />
        ) : action === 'Record dispatch' ? (
          <Fields
            values={v}
            set={change}
            spec={[
              ['evidence', 'Courier or evidence reference'],
              ['note', 'Debit note number'],
            ]}
          />
        ) : action === 'Match statement credit' ? (
          <>
            <T>Applies the confirmed supplier credit against oldest open invoices at this store.</T>
            <Fields
              values={v}
              set={change}
              spec={[
                ['ref', 'Statement credit reference'],
                ['credit', 'Credit amount', 'number'],
              ]}
            />
          </>
        ) : null}
        <Problem error={job.error} />
        <Act label="Confirm claim action" busy={job.pending} onPress={save} />
      </Dialog>
    </Page>
  );
}
export function LostSale() {
  const [open, show] = useState(false),
    [product, pickProduct] = useState<Row>(),
    [count, set] = useState('1'),
    [key, renew] = useState(randomUUID),
    job = useJob();
  return (
    <>
      <Act
        label="Lost sale"
        compact
        kind="outline"
        onPress={() => {
          pickProduct(undefined);
          renew(randomUUID());
          set('1');
          show(true);
        }}
      />
      <Dialog open={open} title="Record unmet demand" close={() => show(false)}>
        <MedicineSearch onPick={(r) => pickProduct(r.product)} />
        <T>{product?.name}</T>
        <Field label="Units unavailable" number value={count} onChange={set} />
        <Problem error={job.error} />
        <Act
          label="Record lost sale"
          disabled={!product}
          busy={job.pending}
          onPress={() =>
            job.run(
              () => api.post('/trade/lost', { id: key, medicine: product?.id, quantity: Number(count) }),
              'Demand recorded',
              () => show(false),
            )
          }
        />
      </Dialog>
    </>
  );
}
