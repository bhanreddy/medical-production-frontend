import { useState } from 'react';
import { Act, Dialog, Field, Line, Page, Panel, Problem, Status, T, Table, Tabs, grow } from '@/workspace/ui';
import { api, date, money, useGet, useJob, type Row } from '@/workspace/data';
import { useShopAction } from '@/workspace/work/context';
import Scanner from '@/workspace/Scanner';

const path = '/inventory/stocktakes';
export default function Stocktakes() {
  const [unit, chooseUnit] = useState('UNIT');
  const manager = useShopAction('medical.inventory.manage');
  const [id, select] = useState(''),
    [name, setName] = useState(''),
    [query, search] = useState(''),
    [tab, filter] = useState('All');
  const [item, choose] = useState<Row>(),
    [quantity, setQuantity] = useState(''),
    [action, confirm] = useState(''),
    [scan, camera] = useState(false);
  const list = useGet<Row[]>(path, undefined, !id),
    detail = useGet(path + '/' + id, undefined, !!id),
    job = useJob();
  const session = detail.data?.session,
    items: Row[] = detail.data?.items || [],
    live = session?.status === 'IN_PROGRESS',
    approved = session?.status === 'APPROVED';
  const counted = items.filter((i) => i.count_version),
    changed = items.filter((i) => i.moved),
    variances = counted.filter((i) => i.difference);
  const rows = items.filter(
    (i) =>
      [i.medicine_name, i.batch_number, i.barcode, i.primary_barcode]
        .join(' ')
        .toLowerCase()
        .includes(query.toLowerCase().trim()) &&
      (tab === 'All' ||
        (tab === 'Pending' && !i.count_version) ||
        (tab === 'Changed' && i.moved) ||
        (tab === 'Variance' && i.count_version && i.difference)),
  );
  function open(id: string) {
    job.clear();
    search('');
    filter('All');
    select(id);
  }
  function run(step: string) {
    return job.run(
      () => api.post(path + '/' + id + '/' + step, {}),
      'Stocktake updated',
      () => confirm(''),
    );
  }
  function count() {
    if (!item) return;
    return job.run(
      () =>
        api.post(path + '/' + id + '/count', {
          medicineId: item.medicine_id,
          batchId: item.batch_id,
          previousCount: item.count_version,
          recountMoved: !!item.moved,
          rawQuantity: Number(quantity),
          unitType: unit,
          replaceTotal: true,
          scannedBarcode: query === item.barcode ? query : undefined,
        }),
      'Count saved',
      () => {
        choose(undefined);
        search('');
      },
    );
  }
  if (!id)
    return (
      <Page title="Stocktakes" subtitle="Count stock by batch. A manager reviews differences before posting.">
        {manager && (
          <Panel>
            <Line>
              <Field
                label="Stocktake name"
                value={name}
                onChange={setName}
                style={{ flexGrow: 1 }}
                maxLength={200}
              />
              <Act
                label="Create stocktake"
                busy={job.pending}
                disabled={!name.trim()}
                onPress={() =>
                  job.run(async () => {
                    const res = await api.post(path, { name, isBlindCount: true });
                    setName('');
                    open(res.data.data.id);
                  }, 'Stocktake created')
                }
              />
            </Line>
          </Panel>
        )}
        <Problem error={job.error} />
        <Status query={list}>
          <Table
            data={list.data || []}
            empty="No stocktakes yet."
            columns={[
              ['Name', (r) => r.name],
              ['Created', (r) => date(r.created_at)],
              ['Status', (r) => r.status.replaceAll('_', ' ')],
              ['Review', (r) => <Act compact kind="outline" label="Open count" onPress={() => open(r.id)} />],
            ]}
          />
        </Status>
      </Page>
    );
  return (
    <Page
      title={session?.name || 'Stocktake'}
      actions={
        <Line>
          <Act label="Refresh count" kind="outline" onPress={() => detail.refetch()} />
          <Act label="All stocktakes" kind="outline" onPress={() => open('')} />
        </Line>
      }
    >
      <Status query={detail}>
        <Panel>
          <Line>
            <T bold style={grow}>
              {session?.status.replaceAll('_', ' ')} · {counted.length} of {items.length} counted
            </T>
            {manager && session?.status === 'DRAFT' && (
              <Act label="Start count" busy={job.pending} onPress={() => run('start')} />
            )}
            {manager && live && (
              <Act
                label="Review and approve"
                disabled={!items.length || counted.length !== items.length || !!changed.length}
                onPress={() => confirm('approve')}
              />
            )}
            {manager && approved && (
              <Act label="Post adjustments" disabled={!!changed.length} onPress={() => confirm('post')} />
            )}
            {manager && ['DRAFT', 'IN_PROGRESS', 'APPROVED'].includes(session?.status) && (
              <Act label="Cancel session" kind="outline" onPress={() => confirm('cancel')} />
            )}
          </Line>
          {manager && !!items.length && (
            <T>
              {variances.length} differences · Net cost change{' '}
              {money(variances.reduce((s, r) => s + r.value_difference_paise, 0) / 100)}
            </T>
          )}
          {live && (
            <T muted>Enter the total on the shelf, including zero. A recount replaces the previous total.</T>
          )}
          {!!changed.length && (live || approved) && (
            <T>
              {approved
                ? 'Stock moved after approval. Cancel and start a new count.'
                : 'Stock changed. Refresh and recount changed batches before approval.'}
            </T>
          )}
        </Panel>
        {!item && !action && <Problem error={job.error} />}
        {!!items.length && (
          <>
            <Line>
              <Field
                label="Medicine, barcode or batch"
                value={query}
                onChange={search}
                style={{ flexGrow: 1 }}
              />
              <Act label="Scan barcode" kind="outline" onPress={() => camera(true)} />
            </Line>
            <Tabs
              items={manager ? ['All', 'Pending', 'Changed', 'Variance'] : ['All', 'Pending', 'Changed']}
              value={tab}
              onChange={filter}
            />
            <Table
              data={rows}
              columns={[
                ['Medicine', (r) => r.medicine_name],
                ['Batch', (r) => r.batch_number],
                ['Expiry', (r) => date(r.expiry_date)],
                ['Counted', (r) => (r.count_version ? String(r.physical_quantity) : 'Pending')],
                [
                  'Review',
                  (r) =>
                    r.moved && (live || approved)
                      ? 'Changed'
                      : manager && r.count_version
                        ? 'Expected ' + r.expected_quantity + ' · Δ ' + r.difference
                        : '—',
                ],
                [
                  'Action',
                  (r) =>
                    live ? (
                      <Act
                        compact
                        label={r.count_version ? 'Recount' : 'Count'}
                        onPress={() => {
                          job.clear();
                          chooseUnit('UNIT');
                          choose(r);
                          setQuantity('');
                        }}
                      />
                    ) : (
                      '—'
                    ),
                ],
              ]}
            />
          </>
        )}
      </Status>
      <Dialog open={scan} title="Scan barcode" close={() => camera(false)}>
        {scan && (
          <Scanner
            onScan={(value) => {
              if (/^(\]d2|\]C1|\(01\)|01\d{14}\d{2})/.test(value)) {
                void job.run(async () => {
                  const r = (await api.get('/trade/scan', { params: { code: value } })).data.data;
                  const exact = items.find((i) => i.batch_id === r.batch_id);
                  if (!exact) throw Error('Scanned lot is outside this stocktake.');
                  chooseUnit('UNIT');
                  choose(exact);
                  setQuantity('');
                });
              } else search(value);
              filter('All');
              camera(false);
            }}
          />
        )}
      </Dialog>
      <Dialog open={!!item} title={item?.medicine_name || 'Count'} close={() => choose(undefined)}>
        <T>
          Batch {item?.batch_number} · {date(item?.expiry_date)}
        </T>
        <Tabs items={['UNIT', 'STRIP', 'BOX']} value={unit} onChange={chooseUnit} />
        <Field label="Physical units" number value={quantity} onChange={setQuantity} />
        <Problem error={job.error} />
        <Act label="Save count" disabled={!/^\d+$/.test(quantity)} busy={job.pending} onPress={count} />
      </Dialog>
      <Dialog
        open={!!action}
        title={
          action === 'cancel'
            ? 'Cancel this count?'
            : action === 'approve'
              ? 'Approve counts?'
              : 'Adjust stock and post to ledger?'
        }
        close={() => confirm('')}
      >
        <T>
          {counted.length} batches counted · {variances.length} differences
        </T>
        <Problem error={job.error} />
        <Act label={'Confirm ' + action} busy={job.pending} onPress={() => run(action)} />
      </Dialog>
    </Page>
  );
}
