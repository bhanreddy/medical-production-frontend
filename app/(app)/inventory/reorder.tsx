import { SupplierOrders } from '@/workspace/SupplierOrders';
import { useShopAction } from '@/workspace/work/context';
import { useState } from 'react';
import { Image, View } from 'react-native';
import { RefreshCw, Package, Bookmark, Layers } from 'lucide-react-native';
import { Page, Line, Act, T, Panel, Badge, Status, Table, useSpace, Col, grow, go } from '@/workspace/ui';
import { useGet, date, type Row } from '@/workspace/data';
export default function Reorder() {
  const canOrder = useShopAction('medical.procurement.manage');
  const { small, c } = useSpace(),
    [tab, set] = useState('Reorder recommendations');
  const rec = useGet<Row[]>('/inventory/reorder-recommendations'),
    book = useGet<Row[]>('/shortbook/consolidated');
  return (
    <Page>
      <Line style={{ flexDirection: small ? 'column' : 'row', gap: 24 }}>
        <Col style={small ? { width: '100%' } : grow}>
          <Line style={{ flexWrap: 'nowrap', alignItems: 'flex-start' }}>
            <View style={{ padding: 9, borderRadius: 11, backgroundColor: c.primaryLight }}>
              <Package color={c.primary} size={21} />
            </View>
            <Col style={{ ...grow, gap: 5 }}>
              <T size={small ? 23 : 28} bold>
                Reorder & Shortbook
              </T>
              <T muted>Plan replenishment using demand, supplier lead times, and available stock.</T>
            </Col>
          </Line>
          <Line>
            {['Reorder recommendations', 'Consolidated shortbook'].map((item, i) => (
              <Act
                key={item}
                icon={i ? Bookmark : Package}
                label={
                  (i ? 'Shortbook' : 'Reorder Recommendations') +
                  ' (' +
                  ((i ? book : rec).data?.length || 0) +
                  ')'
                }
                kind={tab === item ? 'solid' : 'outline'}
                style={{ borderRadius: 24 }}
                onPress={() => set(item)}
              />
            ))}
          </Line>
        </Col>
        <View style={{ width: small ? '70%' : '34%', maxWidth: 400, aspectRatio: 1.5 }}>
          <Image
            source={require('../../../assets/images/reorder-shortbook.png')}
            resizeMode="contain"
            style={{ position: 'absolute', width: '100%', height: '100%' }}
          />
        </View>
      </Line>
      {canOrder && <SupplierOrders />}
      <Panel style={{ padding: 0, gap: 0, overflow: 'hidden' }}>
        <Line style={{ padding: 14 }}>
          <Line style={{ flexWrap: 'nowrap', flexGrow: 1, flexBasis: small ? '100%' : '45%' }}>
            <Layers size={18} color={c.text.primary} />
            <T style={grow} bold>
              {tab === 'Reorder recommendations'
                ? 'Replenishment Candidates (Safety Stock & Lead Time Demand)'
                : 'Consolidated shortbook'}
            </T>
          </Line>
          {tab === 'Reorder recommendations' && (
            <Badge tone="warning">
              {rec.data?.filter((item) => item.warehouseAvailableUnits > 0).length || 0} Available in Central
              Warehouse
            </Badge>
          )}
          <Act
            only
            label="Refresh"
            icon={RefreshCw}
            kind="outline"
            onPress={() => {
              void rec.refetch();
              void book.refetch();
            }}
          />
          {tab !== 'Reorder recommendations' && (
            <Act label="Open shortbook" kind="quiet" onPress={() => go('/shortbook')} />
          )}
        </Line>
        {tab === 'Reorder recommendations' ? (
          <Status query={rec}>
            <Table
              data={rec.data || []}
              empty="No replenishment candidates."
              columns={[
                ['Medicine name', (r) => r.medicineName, 1.4],
                ['Available', (r) => r.availableStock],
                ['Demand / day', (r) => r.avgDailyDemand],
                ['Cover', (r) => r.daysOfCover + ' days'],
                ['Reorder point', (r) => r.reorderPoint],
                ['Deficit', (r) => r.calculatedDeficit],
                ['Pack / MOQ', (r) => r.packSize + ' / ' + (r.minimumOrderQuantity ?? 1)],
                [
                  'Recommended',
                  (r) => (
                    <Col>
                      <T bold>{r.recommendedQuantity}</T>
                      <T size={11} muted>
                        {r.recommendedType?.replaceAll('_', ' ')} · {r.reason}
                      </T>
                      {!!r.warehouseAvailableUnits && <T>Warehouse {r.warehouseAvailableUnits}</T>}
                    </Col>
                  ),
                  1.6,
                ],
              ]}
            />
          </Status>
        ) : (
          <Status query={book}>
            <Table
              data={book.data || []}
              empty="No active shortage entries in shortbook."
              columns={[
                ['Medicine', (r) => r.medicineName],
                ['Generic', (r) => r.genericName],
                ['Requested', (r) => r.totalQuantityNeeded],
                ['Requests', (r) => r.requestCount],
                ['Customers', (r) => r.customerRequestCount],
                ['Rx shortages', (r) => r.prescriptionShortageCount],
                ['Supplier', (r) => r.preferredSupplierName],
                ['Sources', (r) => r.sources?.join(', ')],
                ['Latest', (r) => date(r.lastRequestedAt)],
              ]}
            />
          </Status>
        )}
      </Panel>
    </Page>
  );
}
