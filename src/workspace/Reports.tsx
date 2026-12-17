import React, { useState } from 'react';
import { Interaction, transition } from './Interaction';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import { date, reportPeriod, reportBounds } from './dates';
import {
  LineChart as LineChartIcon,
  ShoppingCart,
  Wallet,
  FileText,
  PieChart,
  Download,
} from 'lucide-react-native';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { formatInr } from '@/lib/formatInr';
import { api, notify, useJob, isDay } from './data';
import { Page, Panel, Line, Act, T, Field, Table, Problem, go, Badge, useSpace, Col, grow } from './ui';
import { Stats } from './Metrics';
import { csv } from './files';
const toast = { error: (s: string) => notify(s, 'error'), success: (s: string) => notify(s) };
const REPORTS = [
  {
    id: 'sales',
    title: 'Sales report',
    desc: 'Invoice-wise GST and payment summary for any period.',
    icon: LineChartIcon,
    tone: 'sapphire',
  },
  {
    id: 'purchase',
    title: 'Purchase report',
    desc: 'Inward value, ITC alignment, and supplier mix.',
    icon: ShoppingCart,
    tone: 'blue',
  },
  {
    id: 'expense',
    title: 'Expense report',
    desc: 'Category burn and voucher trail for audits.',
    icon: Wallet,
    tone: 'amber',
  },
  {
    id: 'gst',
    title: 'GST report',
    desc: 'GSTR-friendly totals with intra / inter split.',
    icon: FileText,
    tone: 'violet',
  },
  {
    id: 'pnl',
    title: 'Profit & loss',
    desc: 'Revenue, COGS, and margin at shop level.',
    icon: PieChart,
    tone: 'violet',
  },
] as const;

type ReportId = (typeof REPORTS)[number]['id'];

type SummaryItem = { label: string; value: string };
type ReportPreview = {
  title: string;
  summary: SummaryItem[];
  columns: string[];
  rows: Array<(string | number)[]>;
};

function titleCase(value: string) {
  return value.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

export const ReportsHubPage: React.FC = () => {
  const { width, c, phone, subtle } = useSpace(),
    desktop = width >= 1100,
    { reduceMotion } = useGlassPreferences();
  const [selected, setSelected] = useState<ReportId>('sales');
  const [fromDate, setFromDate] = useState(() => reportPeriod().from);
  const [toDate, setToDate] = useState(() => reportPeriod().to);
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<ReportPreview | null>(null);

  const selectedMeta = REPORTS.find((r) => r.id === selected)!;

  const generateReport = async () => {
    if (!isDay(fromDate) || !isDay(toDate)) {
      toast.error('Select both from and to dates');
      return;
    }
    if (fromDate > toDate) {
      toast.error('From date must be on or before to date');
      return;
    }

    const { from: startISO, to: endISO } = reportBounds(fromDate, toDate);

    setLoading(true);
    try {
      let nextPreview: ReportPreview;

      switch (selected) {
        case 'sales': {
          const [productsRes, pnlRes] = await Promise.all([
            api.get('/reports/product-wise', { params: { from: startISO, to: endISO } }),
            api.get('/reports/profit-loss', { params: { from: startISO, to: endISO } }),
          ]);
          const products = productsRes.data?.data ?? [];
          const pnl = pnlRes.data?.data ?? {};
          nextPreview = {
            title: 'Sales report',
            summary: [
              { label: 'Net revenue', value: formatInr(Number(pnl.net_revenue ?? 0), 2) },
              { label: 'Gross revenue', value: formatInr(Number(pnl.gross_revenue ?? 0), 2) },
              { label: 'Products sold', value: String(products.length) },
            ],
            columns: ['Product', 'Qty sold', 'Revenue'],
            rows: products.map((r: Record<string, unknown>) => [
              String(r.medicine_name ?? 'Unknown'),
              Number(r.total_qty_sold ?? 0),
              formatInr(Number(r.total_revenue ?? 0), 2),
            ]),
          };
          break;
        }
        case 'purchase': {
          const res = await api.get('/reports/gst-purchases', { params: { from: startISO, to: endISO } });
          const rows = res.data?.data ?? [];
          const totalTaxable = rows.reduce(
            (a: number, r: Record<string, unknown>) => a + Number(r.taxable_amount ?? 0),
            0,
          );
          const totalGst = rows.reduce(
            (a: number, r: Record<string, unknown>) => a + Number(r.total_gst ?? 0),
            0,
          );
          nextPreview = {
            title: 'Purchase report',
            summary: [
              { label: 'Taxable value', value: formatInr(totalTaxable, 2) },
              { label: 'Input GST', value: formatInr(totalGst, 2) },
              { label: 'GST slabs', value: String(rows.length) },
            ],
            columns: ['GST %', 'Taxable', 'CGST', 'SGST', 'Total GST'],
            rows: rows.map((r: Record<string, unknown>) => [
              `${Number(r.gst_rate ?? 0)}%`,
              formatInr(Number(r.taxable_amount ?? 0), 2),
              formatInr(Number(r.cgst ?? 0), 2),
              formatInr(Number(r.sgst ?? 0), 2),
              formatInr(Number(r.total_gst ?? 0), 2),
            ]),
          };
          break;
        }
        case 'expense': {
          const [summaryRes, expenses] = await Promise.all([
            api.get('/expenses/summary', { params: { from: fromDate, to: toDate } }),
            fetchAllPages<Record<string, unknown>>('/expenses', { from: fromDate, to: toDate }),
          ]);
          const summary = summaryRes.data?.data?.summary ?? [];
          const grandTotal = Number(summaryRes.data?.data?.grand_total ?? 0);
          nextPreview = {
            title: 'Expense report',
            summary: [
              { label: 'Total spend', value: formatInr(grandTotal, 2) },
              { label: 'Categories', value: String(summary.length) },
              { label: 'Line items', value: String(expenses.length) },
            ],
            columns: ['Date', 'Category', 'Description', 'Amount', 'Paid via'],
            rows: expenses.map((r: Record<string, unknown>) => [
              r.expense_date ? date(String(r.expense_date)) : '—',
              titleCase(String(r.category ?? '')),
              String(r.description ?? '—'),
              formatInr(Number(r.amount ?? 0), 2),
              titleCase(String(r.payment_mode ?? 'cash')),
            ]),
          };
          break;
        }
        case 'gst': {
          const res = await api.get('/reports/gst-sales', { params: { from: startISO, to: endISO } });
          const rows = res.data?.data ?? [];
          const totalTaxable = rows.reduce(
            (a: number, r: Record<string, unknown>) => a + Number(r.taxable_amount ?? 0),
            0,
          );
          const totalGst = rows.reduce(
            (a: number, r: Record<string, unknown>) => a + Number(r.total_gst ?? 0),
            0,
          );
          nextPreview = {
            title: 'GST report',
            summary: [
              { label: 'Taxable sales', value: formatInr(totalTaxable, 2) },
              { label: 'Output GST', value: formatInr(totalGst, 2) },
              { label: 'Gross (incl. GST)', value: formatInr(totalTaxable + totalGst, 2) },
            ],
            columns: ['GST %', 'Taxable', 'CGST', 'SGST', 'Total GST', 'Gross'],
            rows: rows.map((r: Record<string, unknown>) => [
              `${Number(r.gst_rate ?? 0)}%`,
              formatInr(Number(r.taxable_amount ?? 0), 2),
              formatInr(Number(r.cgst ?? 0), 2),
              formatInr(Number(r.sgst ?? 0), 2),
              formatInr(Number(r.total_gst ?? 0), 2),
              formatInr(Number(r.gross_amount ?? 0), 2),
            ]),
          };
          break;
        }
        case 'pnl': {
          const res = await api.get('/reports/profit-loss', { params: { from: startISO, to: endISO } });
          const p = res.data?.data ?? {};
          nextPreview = {
            title: 'Profit & loss',
            summary: [
              { label: 'Net revenue', value: formatInr(Number(p.net_revenue ?? 0), 2) },
              { label: 'COGS', value: formatInr(Number(p.cogs ?? 0), 2) },
              { label: 'Gross profit', value: formatInr(Number(p.gross_profit ?? 0), 2) },
              { label: 'Expenses', value: formatInr(Number(p.total_expenses ?? 0), 2) },
              { label: 'Net profit', value: formatInr(Number(p.net_profit ?? 0), 2) },
              { label: 'Gross margin', value: `${Number(p.gross_margin_pct ?? 0).toFixed(2)}%` },
            ],
            columns: ['Metric', 'Amount'],
            rows: [
              ['Gross revenue', formatInr(Number(p.gross_revenue ?? 0), 2)],
              ['Returns', formatInr(Number(p.total_returns ?? 0), 2)],
              ['Net revenue', formatInr(Number(p.net_revenue ?? 0), 2)],
              ['Cost of goods sold', formatInr(Number(p.cogs ?? 0), 2)],
              ['Gross profit', formatInr(Number(p.gross_profit ?? 0), 2)],
              ['Operating expenses', formatInr(Number(p.total_expenses ?? 0), 2)],
              ['Net profit', formatInr(Number(p.net_profit ?? 0), 2)],
            ],
          };
          break;
        }
        default:
          throw new Error('Unknown report type');
      }

      setPreview(nextPreview);
      toast.success(`${nextPreview.title} generated`);
    } catch (e: unknown) {
      const msg = (e as { response?: { data?: { error?: { message?: string } | string } } })?.response?.data
        ?.error;
      const message =
        (typeof msg === 'object' && msg?.message) ||
        (typeof msg === 'string' ? msg : null) ||
        (e instanceof Error ? e.message : 'Failed to generate report');
      toast.error(message);
      setPreview(null);
    } finally {
      setLoading(false);
    }
  };

  const job = useJob();
  return (
    <Page
      title="Reports"
      subtitle="Pick a report, set the period, then generate to preview results."
      style={{ gap: 16 }}
    >
      <Panel style={{ padding: 16 }}>
        <Line
          style={{
            alignItems: width < 640 ? 'stretch' : 'flex-end',
            flexDirection: width < 640 ? 'column' : 'row',
            gap: 16,
          }}
        >
          <Field
            style={{ flexGrow: 1, flexBasis: width < 640 ? undefined : 140 }}
            label="From date"
            placeholder="YYYY-MM-DD"
            editable={!loading}
            value={fromDate}
            onChange={(v) => {
              setFromDate(v);
              setPreview(null);
            }}
          />
          <Field
            style={{ flexGrow: 1, flexBasis: width < 640 ? undefined : 140 }}
            label="To date"
            placeholder="YYYY-MM-DD"
            editable={!loading}
            value={toDate}
            onChange={(v) => {
              setToDate(v);
              setPreview(null);
            }}
          />
          <Act
            style={phone ? { width: '100%' } : undefined}
            label="Generate report"
            busy={loading}
            onPress={generateReport}
          />
        </Line>
      </Panel>
      <Line
        style={{
          flexDirection: desktop ? 'row' : 'column',
          gap: 16,
          alignItems: desktop ? 'flex-start' : 'stretch',
        }}
      >
        <Line style={{ width: desktop ? 320 : '100%', gap: 10, alignItems: 'stretch' }}>
          {REPORTS.map((r) => {
            const active = r.id === selected,
              Icon = r.icon;
            const ink = active ? c.text.inverse : c.text.primary;
            return (
              <Interaction
                label={r.title}
                testID={'report-' + r.id}
                key={r.id}
                selected={active}
                disabled={loading}
                duration={160}
                onPress={() => {
                  setSelected(r.id);
                  setPreview(null);
                }}
                style={{
                  width: desktop ? '100%' : undefined,
                  flexBasis: desktop ? undefined : '47%',
                  flexGrow: 1,
                  maxWidth: desktop ? '100%' : '49%',
                  backgroundColor: active ? c.primary : c.surface,
                  borderRadius: 10,
                  borderWidth: 2,
                  borderColor: active ? c.primary : c.border,
                  padding: 12,
                  opacity: loading ? 0.6 : 1,
                }}
                activeStyle={active ? undefined : { borderColor: c.primary + '66' }}
              >
                <Line
                  style={{
                    alignItems: 'flex-start',
                    flexDirection: desktop ? 'row' : 'column',
                    gap: desktop ? 10 : 8,
                    flexWrap: 'nowrap',
                  }}
                >
                  <Col
                    style={{
                      width: 32,
                      height: 32,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: active ? '#ffffff47' : c.border,
                      backgroundColor: active ? '#ffffff29' : subtle,
                      ...transition('background-color, border-color', reduceMotion ? 0 : 160),
                    }}
                  >
                    <Icon
                      size={19}
                      color={
                        active
                          ? ink
                          : r.tone === 'amber'
                            ? c.warning
                            : r.tone === 'violet'
                              ? c.accent
                              : c.primary
                      }
                    />
                  </Col>
                  <Col style={{ gap: 4, ...(desktop ? grow : { width: '100%' }) }}>
                    <T bold size={15} color={ink} style={transition('color', reduceMotion ? 0 : 160)}>
                      {r.title}
                    </T>
                    <T
                      size={12}
                      color={active ? ink : c.text.secondary}
                      style={transition('color', reduceMotion ? 0 : 160)}
                    >
                      {r.desc}
                    </T>
                  </Col>
                </Line>
              </Interaction>
            );
          })}
        </Line>
        <Panel style={{ ...(desktop ? grow : {}), gap: 22, padding: phone ? 16 : 24 }}>
          <Line>
            <Col style={{ gap: 3, ...grow }}>
              <T size={12} muted bold>
                PREVIEW
              </T>
              <T bold size={18}>
                {preview?.title || selectedMeta.title}
              </T>
              {isDay(fromDate) && isDay(toDate) && (
                <T muted>
                  {date(fromDate)} – {date(toDate)}
                </T>
              )}
            </Col>
            {preview && <Badge tone="success">Generated</Badge>}
          </Line>
          {!preview ? (
            <T
              muted
              style={{
                padding: 24,
                borderStyle: 'dashed',
                borderWidth: 2,
                borderColor: c.border,
                borderRadius: 12,
                textAlign: 'center',
              }}
            >
              Select a report type and date range, then click <T bold>Generate report</T>.
            </T>
          ) : (
            <>
              <Stats items={preview.summary.map((s) => [s.label, s.value])} />
              <Table
                data={preview.rows}
                columns={preview.columns.map((c, i) => [c, (r: (string | number)[]) => r[i]])}
              />
              <Act
                label="Export CSV"
                icon={Download}
                busy={job.pending}
                onPress={() =>
                  job.run(() =>
                    csv(selected + '-' + fromDate + '-' + toDate, [preview.columns, ...preview.rows]),
                  )
                }
              />

              <Problem error={job.error} />
            </>
          )}
        </Panel>
      </Line>
      <Act
        label="Accounting"
        kind="quiet"
        style={{ alignSelf: 'flex-end' }}
        onPress={() => go('/reports/accounting')}
      />
    </Page>
  );
};
