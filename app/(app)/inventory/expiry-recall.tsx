import { useShopAction } from '@/workspace/work/context';
import { useState, useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useFrameCallback,
  useAnimatedStyle,
  Easing,
  type SharedValue,
} from 'react-native-reanimated';
import { RefreshCw, Play, Pause } from 'lucide-react-native';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import {
  Page,
  Line,
  Panel,
  Act,
  T,
  Tabs,
  Status,
  Table,
  useSpace,
  Col,
  grow,
  Dialog,
  Fields,
  Problem,
} from '@/workspace/ui';
import { Stats } from '@/workspace/Metrics';
import { MedicineSearch } from '@/workspace/MedicineSearch';
import { useGet, date, money, api, useJob, keyOf, type Row } from '@/workspace/data';
function Slide({ clock, second = false }: { clock: SharedValue<number>; second?: boolean }) {
  const style = useAnimatedStyle(() => {
    const progress = ((clock.value + (second ? 1000 : 0)) % 2000) / 2000;
    const ease = Easing.bezier(0.2, 0.72, 0.25, 1).factory();
    const entered = ease(Math.min(progress / 0.14, 1));
    const exit = ease(Math.min(1, Math.max(0, (progress - 0.5) / 0.12)));
    return {
      opacity: entered * (1 - exit),
      transform: [
        { translateX: 36 * (1 - entered) },
        { translateY: 5 * (1 - entered) },
        { scale: 0.96 + entered * 0.04 },
      ],
    };
  });
  return (
    <Animated.Image
      testID={second ? 'recall-art' : 'expiry-art'}
      source={
        second
          ? require('../../../assets/images/recall-inspection.png')
          : require('../../../assets/images/expiry-stock.png')
      }
      resizeMode="contain"
      style={[StyleSheet.absoluteFill, { width: '100%', height: '100%' }, style]}
    />
  );
}
function Art() {
  const { reduceMotion } = useGlassPreferences(),
    [paused, pause] = useState(false),
    clock = useSharedValue(500);
  const frame = useFrameCallback(({ timeSincePreviousFrame: delta }) => {
    clock.value = (clock.value + (delta || 0)) % 2000;
  }, false);
  useEffect(() => {
    if (reduceMotion) clock.value = 500;
    frame.setActive(!reduceMotion && !paused);
    return () => frame.setActive(false);
  }, [reduceMotion, paused, frame]);
  return (
    <View style={{ width: '100%', aspectRatio: 1.5, maxWidth: 400, alignSelf: 'center' }}>
      <Slide clock={clock} />
      <Slide clock={clock} second />
      {!reduceMotion && (
        <Act
          icon={paused ? Play : Pause}
          label={paused ? 'Resume illustrations' : 'Pause illustrations'}
          kind="outline"
          compact
          only
          style={{ position: 'absolute', bottom: 0, right: 0 }}
          onPress={() => pause(!paused)}
        />
      )}
    </View>
  );
}
const windows = ['Expired', '0–30D', '31–60D', '61–90D', '91–180D', '181–365D'],
  bounds = [-Infinity, 0, 30, 60, 90, 180, 365];
export default function Recall() {
  const [tab, change] = useState('Expiry Intelligence'),
    [window, set] = useState('Expired'),
    i = windows.indexOf(window),
    risk = tab === 'Expiry Intelligence';
  const { width, c } = useSpace(),
    owner = useShopAction('medical.inventory.manage'),
    job = useJob();
  const [action, choose] = useState(''),
    [v, fields] = useState<Row>({}),
    [target, pick] = useState<Row>({});
  const stock = useGet('/inventory/expiry-risk', { days: 365 }, risk),
    recalls = useGet<Row[]>('/inventory/recalls', undefined, !risk);
  const base = '/inventory/recalls/' + keyOf(target);
  const details=useGet(base,undefined,action==='Recall trace');
  const sales = useGet(base + '/trace/sales', undefined, action === 'Recall trace'),
    rx = useGet<Row[]>(base + '/trace/prescriptions', undefined, action === 'Recall trace');
  const list: Row[] = (stock.data?.items || []).filter(
    (r: Row) => r.daysUntilExpiry > bounds[i] && r.daysUntilExpiry <= bounds[i + 1],
  );

  function dialog(name: string, row: Row = {}) {
    job.clear();
    pick(row);
    fields({ severity: 'CLASS_I' });
    choose(name);
  }
  function submit() {
    return job.run(
      async () => {
        if (action === 'Activate recall') await api.post(base + '/activate');
        else {
          if (!v.productId || !v.recallReference || !v.reason || !v.batchNumber?.trim())
            throw Error('Select a product and provide a batch number, reference and reason.');
          const { name, ...payload } = v;
          await api.post('/inventory/recalls', { ...payload, batchNumber: v.batchNumber || null });
        }
      },
      action === 'Activate recall' ? 'Recall activated' : 'Recall draft registered',
      () => choose(''),
    );
  }
  return (
    <Page>
      <Line
        style={{
          flexDirection: width >= 1000 ? 'row' : 'column',
          alignItems: width >= 1000 ? 'center' : 'stretch',
          gap: 22,
        }}
      >
        <Col style={width >= 1000 ? { flex: 1.7 } : undefined}>
          <T bold size={26}>
            Expiry & Recalls
          </T>
          <T muted>Review expiry risks, manage recalls, and trace affected stock.</T>
          <Panel>
            <Line>
              <Col style={{ gap: 3 }}>
                <T muted size={13}>
                  {i ? 'Expiring Units' : 'Expired Units'}
                </T>
                <T bold size={24}>
                  {list.reduce((s, r) => s + Number(r.quantityRemaining || 0), 0)} Units
                </T>
                <T bold color={c.danger}>
                  {money(list.reduce((s, r) => s + Number(r.totalCostExposurePaise || 0), 0) / 100)}
                </T>
              </Col>
              <Col style={{ flexGrow: 1, flexBasis: 300 }}>
                <Tabs items={windows} value={window} onChange={set} />
                <Tabs items={['Expiry Intelligence', 'Product Recalls']} value={tab} onChange={change} />
              </Col>
            </Line>
          </Panel>
        </Col>
        <View style={width >= 1000 ? { flex: 1 } : { width: '72%', maxWidth: 320, alignSelf: 'center' }}>
          <Art />
        </View>
      </Line>
      <Line>
        <T bold style={grow}>
          {!risk
            ? 'Product Recalls'
            : i
              ? 'Batches expiring in ' + window.slice(0, -1) + ' days'
              : 'Expired batches'}
        </T>
        {!risk && owner && (
          <Act label="Register product recall" onPress={() => dialog('Register product recall')} />
        )}
        <Act
          only
          kind="outline"
          label="Refresh"
          icon={RefreshCw}
          onPress={() => void (risk ? stock : recalls).refetch()}
        />
      </Line>
      {risk ? (
        <Status query={stock}>
          <Table
            data={list}
            empty="No batches in this expiry window."
            columns={[
              [
                'Medicine & batch',
                (r) => (
                  <Col style={{ gap: 3 }}>
                    <T bold>{r.medicineName}</T>
                    <T muted size={10}>
                      Batch #{r.batchNumber}
                    </T>
                  </Col>
                ),
                1.5,
              ],
              ['Expiry', (r) => date(r.expiryDate)],
              ['Days left', (r) => (r.daysUntilExpiry <= 0 ? 'EXPIRED' : r.daysUntilExpiry)],
              ['Stock', (r) => r.quantityRemaining],
              ['Daily demand', (r) => r.avgDailyDemand],
              ['At risk', (r) => r.riskQuantityUnits],
              ['Exposure', (r) => money(r.totalCostExposurePaise / 100)],
              ['Action', (r) => r.recommendedAction, 1.3],
            ]}
          />
        </Status>
      ) : (
        <Status query={recalls}>
          <Table
            data={recalls.data || []}
            columns={[
              ['Reference', (r) => r.recall_reference],
              ['Product', (r) => r.product_name],
              ['Batch', (r) => r.batch_number || 'All batches'],
              ['Severity', (r) => r.severity],
              ['Reason', (r) => r.reason],
              ['Status', (r) => r.status],
              [
                'Actions',
                (r) => (
                  <Line>
                    {r.status === 'DRAFT' && owner && (
                      <Act label="Activate" compact onPress={() => dialog('Activate recall', r)} />
                    )}
                    <Act label="Trace" kind="outline" compact onPress={() => dialog('Recall trace', r)} />
                  </Line>
                ),
                1.5,
              ],
            ]}
          />
        </Status>
      )}
      <Dialog title={action} open={!!action} close={() => choose('')}>
        {action === 'Recall trace' ? (
          <Status query={sales}>
            <T bold>
              {target.product_name} · {target.batch_number || 'All batches'}
            </T>
            <Problem error={rx.error} />
            <Problem error={details.error} />
            <Problem error={job.error} />
            {details.data?.tasks?.map((task: Row) => (
              <Panel key={task.id}>
                <T bold>Quarantine · {task.expected_units} units expected</T>
                {task.status === 'COMPLETED' ? (
                  <T>
                    {task.quarantined_units} isolated · Difference {task.discrepancy_units} · {task.notes}
                  </T>
                ) : (
                  <>
                    <Fields
                      spec={[
                        [task.id, 'Units isolated', 'number'],
                        [task.id + 'note', 'Quarantine notes'],
                      ]}
                      values={v}
                      set={fields}
                    />
                    <Act
                      label="Confirm quarantine"
                      busy={job.pending}
                      disabled={!/^\d+$/.test(v[task.id] ?? '')}
                      onPress={() =>
                        job.run(
                          () =>
                            api.post('/inventory/recalls/tasks/' + task.id + '/complete', {
                              quarantinedUnits: Number(v[task.id]),
                              notes: v[task.id + 'note'],
                            }),
                          'Quarantine recorded',
                        )
                      }
                    />
                  </>
                )}
              </Panel>
            ))}

            <Stats
              items={[
                ['Affected invoices', sales.data?.totalInvoicesCount],
                ['Units sold', sales.data?.totalUnitsSold],
                ['Customers', sales.data?.identifiedCustomersCount],
                ['Prescriptions', rx.data?.length],
              ]}
            />
            <Table
              data={sales.data?.invoices || []}
              columns={[
                ['Invoice', (r) => r.invoiceNumber],
                ['Date', (r) => date(r.saleDate)],
                ['Customer', (r) => r.customerName],
                ['Phone', (r) => r.customerPhone],
                ['Units', (r) => r.quantitySold],
              ]}
            />
          </Status>
        ) : (
          <>
            {action === 'Activate recall' ? (
              <T>
                Activate recall {target.recall_reference} for {target.product_name} ·{' '}
                {target.batch_number || 'All batches'} across the organization?
              </T>
            ) : (
              <>
                <MedicineSearch
                  onPick={({ product }) =>
                    fields({
                      ...v,
                      productId: product.id,
                      name: product.name,
                      manufacturer: product.manufacturer,
                    })
                  }
                />
                <T bold>{v.name}</T>
                <Fields
                  spec={[
                    ['recallReference', 'Recall reference'],
                    ['batchNumber', 'Batch number'],
                    ['manufacturer', 'Manufacturer'],
                    ['severity', 'Severity', '', ['CLASS_I', 'CLASS_II', 'CLASS_III']],
                    ['reason', 'Reason', 'area'],
                  ]}
                  values={v}
                  set={fields}
                />
              </>
            )}
            <Problem error={job.error} />
            <Act
              label={action === 'Activate recall' ? 'Confirm activation' : 'Register draft'}
              busy={job.pending}
              onPress={submit}
            />
          </>
        )}
      </Dialog>
    </Page>
  );
}
