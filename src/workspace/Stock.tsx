import { BatchDesk, ProfitReport } from './BatchDesk';
import { useShopAction } from '@/workspace/work/context';
import { Pressable } from 'react-native';
import { useState, useMemo } from 'react';
import { useLocalSearchParams, router } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react-native';
import {
  buildRadarItemsWithStats,
  buildDisposedBatchItems,
  canDisposeBatch,
  matchesAttentionFilter,
  type RadarItem,
} from '@/services/inventoryRadarCore';
import { useExpiryAlerts, type ExpiryFilter } from '@/hooks/useExpiryAlerts';
import { MedicineSearch } from './MedicineSearch';
import {
  Page,
  Panel,
  Line,
  T,
  Field,
  Fields,
  Act,
  Tabs,
  Dialog,
  Problem,
  Status,
  Table,
  go,
  Badge,
  useSpace,
  Col,
  Choice,
  type Spec,
} from './ui';
import { Stats } from './Metrics';
import {
  api,
  date,
  day,
  isDay,
  money,
  keyOf,
  useJob,
  useKeys,
  usePages,
  useGet,
  type Row,
} from './data';
export function Inventory() {
  const [desk,manage]=useState(''), supervisor=useShopAction('medical.approve');
  const { focus } = useLocalSearchParams<{ focus: string }>(),
    [q, set] = useState(''),
    [view, toggle] = useState('Active'),
    [add, show] = useState(false),
    [target, pick] = useState<RadarItem | null>(null),
    [reason, choose] = useState('EXPIRED'),
    [notes, change] = useState(''),
    owner = useShopAction('medical.inventory.manage'),
    job = useJob();
  const { small, c, subtle, width } = useSpace();
  const catalog = useQuery({ queryKey: ['medicines', 'radar'], queryFn: buildRadarItemsWithStats });
  const disposed = useQuery({
    queryKey: ['disposed'],
    queryFn: buildDisposedBatchItems,
    enabled: view === 'Disposed',
  });
  const active = focus === 'low_stock' || focus === 'expiring' ? focus : 'all';
  const s = catalog.data?.stats;
  const match = (r: Row) => [r.name, r.batch].join(' ').toLowerCase().includes(q.trim().toLowerCase());
  const items = useMemo(
    () => catalog.data?.items.filter((r) => match(r) && matchesAttentionFilter(r, active)) || [],
    [catalog.data, q, active],
  );
  useKeys((e) => {
    if (e.key === 'F6' && owner) {
      e.preventDefault();
      show(true);
    }
  });
  const metrics = [
    ['Active batches', s?.totalAssets],
    ['Low stock', s?.criticalStock],
    ['Expiring soon', s?.nearExpiry],
    ['Stock value', s ? money(s.netValuation) : '—'],
  ] as const;
  return (
    <Page
      title="Inventory"
      subtitle={
        catalog.data
          ? catalog.data.items.length +
            (catalog.data.items.length === 1 ? ' active batch' : ' active batches')
          : 'Loading batches…'
      }
      actions={
        <Line>
          <Field
            style={{ width: small ? 165 : 295 }}
            label=""
            placeholder="Search medicine or batch…"
            value={q}
            onChange={set}
          />
          {supervisor && <Act label="Receive strips" onPress={()=>manage('new')}/>}
          {supervisor && <Act kind="outline" label="Batch profit" onPress={()=>manage('profit')}/>}
          {owner && <Act label="Add batch (F6)" onPress={() => show(true)} />}
        </Line>
      }
    >
      <Line>
        {['Active', 'Disposed'].map((k) => (
          <Act
            key={k}
            compact
            label={k === 'Active' ? 'Active inventory' : 'Disposed batches'}
            style={{ borderRadius: 18 }}
            kind={view === k ? 'solid' : 'outline'}
            onPress={() => toggle(k)}
          />
        ))}
        {active !== 'all' && (
          <Act
            label={(active === 'low_stock' ? 'Low stock' : 'Expiring soon') + ' ×'}
            kind="soft"
            onPress={() => router.replace('/inventory')}
          />
        )}
      </Line>
      <Line>
        {metrics.slice(0,supervisor?4:3).map(([label, value], i) => (
          <Panel
            key={label}
            style={{
              flexBasis: width < 640 ? '100%' : small ? '45%' : '21%',
              flexGrow: 1,
              gap: 5,
              padding: 14,
              backgroundColor: subtle,
              borderColor: i === 3 ? c.successLight : c.border,
            }}
          >
            <T bold size={12} muted>
              {label.toUpperCase()}
            </T>
            <T bold size={small ? 19 : 24} color={i === 3 ? c.success : undefined}>
              {value ?? '—'}
            </T>
          </Panel>
        ))}
      </Line>
      {view === 'Active' ? (
        <Status query={catalog}>
          <Table
            data={items}
            columns={[
              [
                'Medicine',
                (r) => (
                  <Pressable onPress={() => go('/inventory/' + r.productId)}>
                    <Col style={{ gap: 3 }}>
                      <T bold>{r.name?.toUpperCase()}</T>
                      <T muted size={10} mono>
                        MASTER SKU · {r.productId}
                      </T>
                    </Col>
                  </Pressable>
                ),
                2.5,
              ],
              ['Batch', (r) => supervisor?<Act compact kind="soft" label={'Manage · '+r.batch} onPress={()=>manage(r.id)}/>:r.batch],
              ['Expiry', (r) => date(r.expiry)],
              ['In stock', (r) => r.qty, 0.75],
              [
                'Status',
                (r) => (
                  <Badge
                    tone={r.status === 'NORMAL' ? 'success' : r.status === 'CRITICAL' ? 'danger' : 'warning'}
                  >
                    {r.status}
                  </Badge>
                ),
              ],
              [
                'Action',
                (r) =>
                  owner && canDisposeBatch(r) ? (
                    <Act
                      label="Dispose"
                      compact
                      kind="outline"
                      onPress={() => {
                        job.clear();
                        pick(r);
                        choose('EXPIRED');
                        change('');
                      }}
                    />
                  ) : (
                    '—'
                  ),
              ],
            ]}
          />
        </Status>
      ) : (
        <Status query={disposed}>
          <Table
            data={disposed.data?.filter(match) || []}
            columns={[
              ['Medicine', (r) => r.name],
              ['Batch', (r) => r.batch],
              ['Expiry', (r) => date(r.expiry)],
              ['Disposed', (r) => date(r.disposedAt)],
              ['By', (r) => r.disposedBy],
              ['Reason', (r) => r.reason],
            ]}
          />
        </Status>
      )}
      {owner&&<Line>
        <Act label="Inventory intelligence" kind="outline" onPress={() => go('/inventory/command-center')} />
        <Act label="Expiry & recalls" kind="outline" onPress={() => go('/inventory/expiry-recall')} />
        <Act label="Reorder" kind="outline" onPress={() => go('/inventory/reorder')} />
      </Line>}
      {desk==='profit'?<ProfitReport close={()=>manage('')}/>:!!desk&&<BatchDesk id={desk} close={()=>manage('')}/>}
      {add && <AddStock close={() => show(false)} strips={supervisor?()=>{show(false);manage('new')}:undefined} />}
      <Dialog title="Dispose batch" open={!!target} close={() => pick(null)}>
        <T bold>
          {target?.name} · {target?.batch} · {target?.qty} units
        </T>
        <T>This removes all remaining units from available stock.</T>
        <Tabs items={['EXPIRED', 'DAMAGED', 'RECALL', 'OTHER']} value={reason} onChange={choose} />
        <Field label="Notes" value={notes} onChange={change} />
        <Problem error={job.error} />
        <Act
          label="Confirm disposal"
          kind="danger"
          busy={job.pending}
          onPress={() =>
            job.run(
              () => api.post('/inventory/batches/' + target?.id + '/dispose', { reason, notes }),
              'Batch disposed',
              () => pick(null),
            )
          }
        />
      </Dialog>
    </Page>
  );
}
const stockFields: Spec[] = [
  ['batch_number', 'Batch number'],
  ['expiry_date', 'Expiry', 'date'],
  ['quantity', 'Quantity', 'number'],
  ['purchase_price', 'Cost', 'number'],
  ['mrp', 'MRP', 'number'],
];
function AddStock({ close,strips }: { close: () => void; strips?:()=>void }) {
  const [product, pick] = useState<Row | null>(null),
    [fresh, create] = useState(false),
    [v, set] = useState<Row>({ category: 'tablet', gst_rate: '12' }),
    job = useJob();
  const commit = () =>
    job.run(
      async () => {
        const cost = Number(v.purchase_price),
          mrp = Number(v.mrp),
          qty = Number(v.quantity);
        if (
          !v.batch_number ||
          !isDay(v.expiry_date) ||
          v.expiry_date < day() ||
          !Number.isInteger(qty) ||
          qty < 1 ||
          !(cost > 0 && mrp >= cost)
        )
          throw Error('Enter a valid unexpired batch, positive quantity and cost ≤ MRP.');
        let p = product;
        if (!p && fresh) {
          if (!v.name?.trim() || !v.manufacturer?.trim()) throw Error('Name and manufacturer are required.');
          p = (
            await api.post('/inventory/medicines', {
              name: v.name,
              category: v.category,
              manufacturer: v.manufacturer,
              generic_name: v.generic_name,
              gst_rate: Number(v.gst_rate),
            })
          ).data.data;
          pick(p);
          create(false);
        }
        if (!p || !keyOf(p)) throw Error('Select a medicine first.');
        await api.post('/purchases', {
          supplier_id: null,
          invoice_number: 'ADD-STOCK-' + Date.now(),
          invoice_date: day(),
          notes: 'Stock added manually',
          items: [
            {
              medicine_id: keyOf(p),
              batch_number: v.batch_number,
              expiry_date: v.expiry_date,
              quantity: qty,
              purchase_price: cost,
              mrp,
              gst_rate: Number(p.gst_rate ?? 12),
              discount: 0,
            },
          ],
        });
      },
      'Stock added',
      close,
    );
  return (
    <Dialog
      title="Add Stock / Batch"
      maxWidth={672}
      backdropColor="rgba(0,0,0,0.5)"
      close={close}
      footer={<Act label="Save & add stock" onPress={commit} busy={job.pending} />}
    >
      {strips && !product && !fresh && <Act kind="outline" label="Receive strips with wholesale pricing" onPress={strips}/>}
      {product ? (
        <Act label={product.name + ' ×'} kind="soft" onPress={() => pick(null)} />
      ) : (
        <>
          {fresh ? (
            <Fields
              spec={[
                ['name', 'Medicine name'],
                ['generic_name', 'Composition'],
                ['manufacturer', 'Manufacturer'],
                ['category', 'Category', '', ['tablet', 'syrup', 'injection', 'other']],
                ['gst_rate', 'GST %', '', ['0', '5', '12', '18', '28']],
              ]}
              values={v}
              set={set}
            />
          ) : (
            <MedicineSearch onPick={(r) => pick(r.product)} />
          )}
          <Act
            kind="quiet"
            label={fresh ? 'Search existing' : 'Create new medicine'}
            onPress={() => create(!fresh)}
          />
        </>
      )}
      <T muted size={12}>Enter quantity, cost and MRP in individual units. New batches use MRP until you set a wholesale markup.</T>
      <Fields columns={2} spec={stockFields} values={v} set={set} />
      <Problem error={job.error} />
    </Dialog>
  );
}
export function Alerts() {
  const [days, set] = useState<ExpiryFilter>(30),
    { rows, isLoading, error } = useExpiryAlerts(days);
  return (
    <Page
      title="Expiry alerts"
      subtitle="Products requiring immediate attention"
      actions={
        <Tabs
          items={['7', '30', '60', '90'].map((d) => 'Within ' + d + ' Days')}
          value={'Within ' + days + ' Days'}
          onChange={(v) => set(Number(v.split(' ')[1]) as ExpiryFilter)}
        />
      }
    >
      <T muted size={12}>
        Prioritize clearance or supplier return for critical batches.
      </T>
      <Problem error={error} />
      {isLoading ? (
        <T>Loading alerts…</T>
      ) : (
        <Table
          data={rows}
          empty="No expiring medicines found in this period."
          columns={[
            ['Product name', (r) => r.productName],
            ['Batch', (r) => r.batchNumber],
            ['Expiry', (r) => r.expiryDate],
            ['Days left', (r) => r.daysLeft],
            ['Current stock', (r) => r.currentStock],
            ['Status', (r) => <Badge tone="warning">{r.status}</Badge>],
          ]}
        />
      )}
    </Page>
  );
}
export function Intelligence() {
  const val = useGet('/inventory/valuation'),
    meds = usePages('/inventory/medicines'),
    classes = useGet<Row[]>('/inventory/classifications'),
    alerts = useGet<Row[]>('/inventory/alerts');
  const [filters, set] = useState<Row>({ category: 'ALL', stock: 'ALL', abc: 'ALL', move: 'ALL', q: '' }),
    [show, expand] = useState<Row | null>(null);
  const classification = new Map(classes.data?.map((r) => [r.medicineId, r])),
    v = val.data;
  const rows = (meds.data || []).map((m) => {
    const cls = classification.get(keyOf(m)),
      stock = Number(m.total_stock || 0);
    return {
      ...m,
      abc: cls?.abcClass || 'C',
      avg: cls?.avgDailySales30d,
      cover: cls?.daysOfCover,
      move: cls?.movementClass || 'NORMAL',
      stock: !stock
        ? 'OUT_OF_STOCK'
        : stock <= Number(m.low_stock_threshold || 10)
          ? 'LOW_STOCK'
          : 'AVAILABLE',
    } as Row;
  });
  const filtered = rows.filter(
    (r) =>
      [r.name, r.generic_name, r.barcode].join(' ').toLowerCase().includes(filters.q.toLowerCase()) &&
      ['category', 'abc', 'move', 'stock'].every((k) => filters[k] === 'ALL' || filters[k] === r[k]),
  );
  return (
    <Page
      title="Inventory overview"
      subtitle="Monitor availability, sales trends, stock value, and alerts."
      actions={
        <Act
          kind="outline"
          label="Refresh overview"
          icon={RefreshCw}
          onPress={() => [val, meds, classes, alerts].forEach((q) => void q.refetch())}
        />
      }
    >
      <Problem error={val.error || alerts.error || classes.error} />
      <Stats
        items={[
          [
            'Total stock value',
            money((v?.totalCostValuePaise || 0) / 100),
            'MRP ' + money((v?.totalMrpValuePaise || 0) / 100),
          ],
          [
            'Gross margin potential',
            (v?.potentialGrossMarginPct || 0) + '%',
            money((v?.potentialGrossMarginPaise || 0) / 100),
          ],
          ['Active SKUs', v?.totalSkus ?? rows.length, (v?.totalUnitsOnHand || 0) + ' Units On Hand'],
          [
            'Out of stock',
            rows.filter((r) => r.stock === 'OUT_OF_STOCK').length,
            rows.filter((r) => r.stock === 'LOW_STOCK').length + ' Low Stock',
          ],
          [
            'Active alerts',
            alerts.data?.length || 0,
            (alerts.data?.filter((a) => a.severity === 'CRITICAL').length || 0) + ' Critical Alerts',
          ],
          ['Health score', (v?.healthScore?.score ?? 100) + '/100', v?.healthScore?.rating || 'GOOD'],
        ]}
      />
      <Line>
        <Field
          label=""
          placeholder="Search medicine, generic or barcode"
          style={{ flexGrow: 2, minWidth: 180 }}
          value={filters.q}
          onChange={(q) => set({ ...filters, q })}
        />
        {Object.entries({
          category: ['ALL', ...new Set<string>(rows.map((r) => r.category).filter(Boolean))],
          stock: ['ALL', 'AVAILABLE', 'LOW_STOCK', 'OUT_OF_STOCK'],
          abc: ['ALL', 'A', 'B', 'C'],
          move: ['ALL', 'FAST_MOVING', 'NORMAL', 'SLOW_MOVING', 'DEAD_STOCK'],
        }).map(([k, items]) => (
          <Choice
            key={k}
            label={
              (
                { category: 'categories', stock: 'stock', abc: 'classes', move: 'velocity' } as Record<
                  string,
                  string
                >
              )[k]
            }
            value={filters[k]}
            items={items}
            onChange={(value) => set({ ...filters, [k]: value })}
          />
        ))}
      </Line>
      <Status query={meds}>
        <Table
          data={filtered}
          empty="No medicines match the selected filter criteria."
          columns={[
            [
              'Medicine & generic',
              (r) => (
                <Col style={{ gap: 3 }}>
                  <T bold>{(show?.id === r.id ? '⌄ ' : '› ') + r.name}</T>
                  <T size={11} muted>
                    {r.generic_name || '—'}
                  </T>
                </Col>
              ),
              1.6,
            ],
            ['Category', (r) => r.category || 'General'],
            ['ABC', (r) => r.abc, 0.6],
            ['Velocity', (r) => r.move.replaceAll('_', ' ')],
            ['Available', (r) => r.total_stock],
            ['Avg daily', (r) => Number(r.avg || 0).toFixed(1)],
            ['Days cover', (r) => (r.cover != null ? (r.cover >= 999 ? '999+' : r.cover + 'd') : '—')],
            ['Cost', (r) => money(r.purchase_price)],
            ['MRP', (r) => money(r.mrp)],
            [
              'Status',
              (r) => (
                <Badge
                  tone={
                    r.stock === 'OUT_OF_STOCK' ? 'danger' : r.stock === 'LOW_STOCK' ? 'warning' : 'success'
                  }
                >
                  {r.stock.replaceAll('_', ' ')}
                </Badge>
              ),
            ],
          ]}
          expansion={{
            label: (r) => 'Batches for ' + r.name,
            open: (r) => !!show && keyOf(show) === keyOf(r),
            toggle: (r) => expand(show && keyOf(show) === keyOf(r) ? null : r),
            content: (r) => (
              <Table
                data={r.medicine_batches || r.batches || []}
                columns={[
                  ['Batch', (r) => r.batch_number],
                  ['Expiry', (r) => r.expiry_date],
                  ['Quantity', (r) => r.quantity_remaining],
                  ['MRP', (r) => money(r.mrp)],
                  ['Cost', (r) => money(r.purchase_price)],
                ]}
              />
            ),
          }}
        />
      </Status>
    </Page>
  );
}
