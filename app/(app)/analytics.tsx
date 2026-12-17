import { useState } from 'react';
import { View, Pressable } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { api, money, type Row } from '@/workspace/data';
import { Page, Line, T, Panel, Tabs, Problem, Empty, grow, useSpace } from '@/workspace/ui';
import { Chart, Stats } from '@/workspace/Metrics';
import { Distribution } from '@/workspace/Distribution';
type PaymentModeEntry = number | { count?: number; amount?: number };

function paymentModeLabel(value: PaymentModeEntry): string {
  if (typeof value === 'number') return String(value);
  const count = Number(value.count ?? 0);
  const amount = Number(value.amount ?? 0);
  if (amount > 0) return `${count} · ₹${amount.toLocaleString('en-IN')}`;
  return String(count);
}

function formatTurnoverRatio(value: unknown): string {
  const n = Number(String(value).replace(/x$/, ''));
  if (!Number.isFinite(n) || n === 0) return '0x';
  return `${n}x`;
}

async function fetchAnalytics(period: string) {
  const [trend, perf, cust, inv, pay, purch] = await Promise.all([
    api.get('/analytics/revenue-trend', { params: { period, range: 30 } }),
    api.get('/analytics/medicine-performance', { params: { limit: 10 } }),
    api.get('/analytics/customer-insights'),
    api.get('/analytics/inventory-health'),
    api.get('/analytics/payment-behaviour'),
    api.get('/analytics/purchase-intelligence'),
  ]);
  return {
    trend: trend.data.data,
    perf: perf.data.data,
    cust: cust.data.data,
    inv: inv.data.data,
    pay: pay.data.data,
    purch: purch.data.data,
  };
}

/** Same shape as API — used when backend is offline or not configured. */
function mockAnalyticsData() {
  return {
    trend: [
      { date: 'Apr 01', revenue: 11800 },
      { date: 'Apr 02', revenue: 14200 },
      { date: 'Apr 03', revenue: 13100 },
      { date: 'Apr 04', revenue: 16800 },
      { date: 'Apr 05', revenue: 15400 },
      { date: 'Apr 06', revenue: 18900 },
      { date: 'Apr 07', revenue: 17600 },
    ],
    perf: [
      { name: 'Paracetamol 500mg', revenue: 48200 },
      { name: 'ORS sachets', revenue: 36100 },
      { name: 'Azithromycin 500', revenue: 29400 },
      { name: 'Amoxicillin 250', revenue: 22800 },
      { name: 'Omeprazole 20', revenue: 19200 },
    ],
    cust: {
      customer_segments: { high_value: 14, regular: 52, at_risk: 9, lost: 4 },
    },
    inv: {
      total_inventory_value: 892400,
      expiry_risk_value: 41800,
      turnover_ratio: '3.1x',
      days_of_supply: 27,
    },
    pay: {
      payment_mode_split: { cash: 32, upi: 48, card: 14, due: 6 },
      outstanding_aging: {
        d0_7: 11200,
        d8_30: 7800,
        d31_60: 2900,
        d60p: 1200,
      },
    },
    purch: {},
  };
}

export default function Analytics() {
  const [period, set] = useState('daily'),
    { c, subtle, width } = useSpace(),
    [highlight, setHighlight] = useState<number | null>(null);
  const q = useQuery({
    queryKey: ['business-analytics', period],
    queryFn: () => fetchAnalytics(period),
    retry: 1,
  });
  const data = q.data ?? (q.isError ? mockAnalyticsData() : null);
  const { inv, perf, cust, pay, trend, purch } = data || {};
  const max = Math.max(1, ...(perf || []).map((r: Row) => Number(r.revenue) || 0));
  return (
    <Page title="Business Analytics" subtitle="Revenue, inventory, customers, and payments">
      <Line>
        <Tabs value={period} items={['daily', 'weekly', 'monthly']} onChange={set} />
      </Line>
      {q.isError && (
        <Problem
          error={
            q.data
              ? 'Last update failed. Displaying cached analytics.'
              : 'Showing demo analytics. Live data is unavailable.'
          }
          retry={() => q.refetch()}
        />
      )}
      {!data ? (
        <Panel>
          <T>Loading analytics…</T>
        </Panel>
      ) : (
        <>
          <Panel style={{ backgroundColor: subtle }}>
            <T bold size={13}>
              Revenue trend
            </T>
            <Chart height={220} points={trend || []} area={false} />
          </Panel>
          <Line style={{ alignItems: 'stretch' }}>
            <Panel
              style={{
                flexBasis: width < 1024 ? '100%' : '45%',
                flexGrow: 1,
                minHeight: 320,
                backgroundColor: subtle,
              }}
            >
              <T bold>Top medicines by revenue</T>
              {!perf?.length && <Empty text="No medicine sales" />}
              {perf?.map((r: Row, i: number) => (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={r.name + ' ' + money(r.revenue)}
                  onHoverIn={() => setHighlight(i)}
                  onHoverOut={() => setHighlight(null)}
                  onPress={() => setHighlight(i === highlight ? null : i)}
                  onFocus={() => setHighlight(i)}
                  onBlur={() => setHighlight(null)}
                  style={{
                    flex: 1,
                    minHeight: 24,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: i === highlight ? c.primaryLight : 'transparent',
                  }}
                >
                  <T size={10} style={{ width: width < 500 ? 75 : 105, textAlign: 'right' }}>
                    {r.name}
                  </T>
                  <View
                    style={{
                      flex: 1,
                      height: '100%',
                      justifyContent: 'center',
                      borderLeftWidth: 1,
                      borderColor: c.border,
                    }}
                  >
                    <View
                      style={{
                        height: '80%',
                        borderTopRightRadius: 4,
                        borderBottomRightRadius: 4,
                        backgroundColor: c.primary,
                        width: (Math.max(0, ((Number(r.revenue) || 0) / max) * 100) + '%') as `${number}%`,
                      }}
                    />
                    {i === highlight && (
                      <View
                        style={{
                          position: 'absolute',
                          right: 5,
                          padding: 6,
                          borderRadius: 4,
                          backgroundColor: c.surface,
                        }}
                      >
                        <T size={12}>{money(r.revenue)}</T>
                      </View>
                    )}
                  </View>
                </Pressable>
              ))}
            </Panel>
            <Panel
              style={{
                flexBasis: width < 1024 ? '100%' : '45%',
                flexGrow: 1,
                minHeight: 320,
                backgroundColor: subtle,
              }}
            >
              <T bold>Customer segments</T>
              <View style={{ flex: 1, justifyContent: 'center' }}>
                <Distribution
                  pie
                  items={['high_value', 'regular', 'at_risk', 'lost'].map((k) => [
                    k,
                    Number(cust?.customer_segments?.[k]) || 0,
                  ])}
                />
              </View>
            </Panel>
          </Line>
          <Stats
            items={[
              ['Inventory value', money(inv?.total_inventory_value)],
              ['Expiry risk', money(inv?.expiry_risk_value)],
              ['Turnover ratio', formatTurnoverRatio(inv?.turnover_ratio)],
              ['Days of supply', inv?.days_of_supply],
            ]}
          />
          <Line style={{ alignItems: 'stretch' }}>
            <Panel style={{ flexBasis: 300, flexGrow: 1 }}>
              <T bold>Payment modes</T>
              {Object.entries(pay?.payment_mode_split || {}).map(([name, entry]) => (
                <Line key={name}>
                  <T style={grow}>{name}</T>
                  <T bold>{paymentModeLabel(entry as PaymentModeEntry)}</T>
                </Line>
              ))}
            </Panel>
            <Panel style={{ flexBasis: 300, flexGrow: 1 }}>
              <T bold>Outstanding aging</T>
              {Object.entries({
                d0_7: '0–7 days',
                d8_30: '8–30 days',
                d31_60: '31–60 days',
                d60p: '60+ days',
              }).map(([key, label]) => (
                <Line key={key}>
                  <T style={grow}>{label}</T>
                  <T bold>{money(pay?.outstanding_aging?.[key])}</T>
                </Line>
              ))}
            </Panel>
          </Line>
          {Object.keys(purch || {}).length > 0 && (
            <Panel>
              <T bold>Purchase intelligence</T>
              {Object.entries(purch)
                .filter(([, v]) => typeof v === 'string' || typeof v === 'number')
                .map(([k, v]) => (
                  <Line key={k}>
                    <T style={grow}>{k.replaceAll('_', ' ')}</T>
                    <T>{String(v)}</T>
                  </Line>
                ))}
            </Panel>
          )}
        </>
      )}
    </Page>
  );
}
