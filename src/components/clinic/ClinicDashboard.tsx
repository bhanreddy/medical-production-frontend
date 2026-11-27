import { useEffect, useRef, useState, type HTMLAttributes } from 'react';
import { Link } from 'react-router-dom';
import { format, formatDistanceToNow } from 'date-fns';
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  CirclePlus,
  Clock3,
  Package,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  Users,
  Wallet,
  ChartNoAxesCombined,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from 'recharts';
import { useClinicDashboardData, useClinicRevenueHistory, type DailyRevenue } from '../../hooks/useClinicDashboardData';

function DashboardCard({ children, className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={`dashboard-card ${className}`}><div className="liquid-content">{children}</div></div>;
}

/** Observe the actual scrolling workspace; reveal each section once. */
function useDashboardReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element || !('IntersectionObserver' in window)) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let observer: IntersectionObserver | undefined;
    const sections = Array.from(element.querySelectorAll<HTMLElement>('[data-reveal]'));
    const observe = () => {
      observer?.disconnect();
      sections.forEach(section => section.classList.remove('reveal-pending'));
      if (motion.matches) return;
      observer = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            entry.target.classList.remove('reveal-pending');
            observer?.unobserve(entry.target);
          }
        });
      }, { root: element.closest('main'), threshold: 0.08 });
      sections.forEach(section => {
        section.classList.add('reveal-pending');
        observer?.observe(section);
      });
    };
    observe();
    motion.addEventListener('change', observe);
    return () => { observer?.disconnect(); motion.removeEventListener('change', observe); };
  }, []);
  return ref;
}


export interface DashboardData {
  today_revenue?: number | string;
  today_bills?: number;
  week_revenue?: number | string;
  outstanding_receivable?: number | string;
  outstanding_payable?: number | string;
  low_stock_count?: number;
  expiry_count_30d?: number;
  shortbook_count?: number;
  alerts?: { low_stock?: number; expiring?: number; shortbook?: number };
  daily_chart?: { date: string; revenue: number; bills?: number }[];
  weekly_chart?: { day: string; revenue: number }[];
  recent_sales?: {
    id: string;
    invoice_number?: string;
    net_amount?: number | string;
    created_at?: string;
    payment_mode?: string;
    customers?: { name?: string | null } | null;
  }[];
}
const currencyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const currency = (value: unknown) => currencyFormatter.format(Number(value) || 0);

export function ClinicDashboardView({
  data,
  loading = false,
  error = false,
  onRefresh,
  revenueDate,
  onRevenueDateChange,
  revenueHistory,
}: {
  data?: DashboardData;
  loading?: boolean;
  error?: boolean;
  onRefresh?: () => void;
  revenueDate: string;
  onRevenueDateChange: (date: string) => void;
  revenueHistory?: {
    data?: DailyRevenue;
    loading: boolean;
    error: boolean;
    onRetry: () => void;
  };
}) {
  const revealRef = useDashboardReveal();
  const [chartStyle, setChartStyle] = useState<'area' | 'line'>('area');
  const unavailable = error && !data;
  const revenue = revenueHistory ? revenueHistory.data?.revenue : data?.today_revenue;
  const bills = Number((revenueHistory ? revenueHistory.data?.bills : data?.today_bills) ?? 0);
  const revenueLoading = revenueHistory?.loading ?? loading;
  const revenueUnavailable = revenueHistory ? !revenueHistory.data : unavailable;
  const recentCustomers = [...new Set((data?.recent_sales ?? []).map(sale => sale.customers?.name?.trim()).filter((customer): customer is string => Boolean(customer)))].slice(0, 3);
  const chart =
    data?.daily_chart?.map((point) => ({
      day: point.date
        ? format(new Date(`${point.date.slice(0, 10)}T12:00:00`), 'EEE')
        : '',
      date: point.date?.slice(0, 10) ?? '',
      revenue: Number(point.revenue) || 0,
      bills: Number(point.bills) || 0,
    })) ||
    data?.weekly_chart?.map((point) => ({
      day: point.day,
      date: '',
      revenue: Number(point.revenue) || 0,
      bills: 0,
    })) ||
    [];
  const attention = [
    {
      label: 'Low stock',
      hint: 'Medicines to replenish',
      count: data?.alerts?.low_stock ?? data?.low_stock_count ?? 0,
      icon: Package,
      tone: 'amber',
      path: '/inventory?focus=low_stock',
    },
    {
      label: 'Expiring soon',
      hint: 'Batches within 30 days',
      count: data?.alerts?.expiring ?? data?.expiry_count_30d ?? 0,
      icon: Clock3,
      tone: 'rose',
      path: '/inventory?focus=expiring',
    },
    {
      label: 'Reorder queue',
      hint: 'Items in your shortbook',
      count: data?.alerts?.shortbook ?? data?.shortbook_count ?? 0,
      icon: ReceiptText,
      tone: 'violet',
      path: '/shortbook',
    },
  ];
  const alertTotal = attention.reduce(
    (sum, item) => sum + (Number(item.count) || 0),
    0,
  );
  const value = (amount: unknown, pending = loading, missing = unavailable) =>
    pending ? (
      <span className="liquid-skeleton" />
    ) : missing ? (
      '—'
    ) : (
      currency(amount)
    );
  return (
    <div ref={revealRef} className="liquid-dashboard nex-dashboard" aria-busy={loading}>
      <h1 className="sr-only">Pharmacy dashboard</h1>
      {!loading && !unavailable && alertTotal > 0 && (
        <div className="dashboard-attention-banner" role="status">
          <span className="status-dot" aria-hidden />
          <span>
            <strong>{alertTotal.toLocaleString('en-IN')}</strong> inventory
            {alertTotal === 1 ? ' item needs' : ' items need'} your attention.
          </span>
          <Link to="/inventory?focus=low_stock">Review stock</Link>
        </div>
      )}
      {error && (
        <div className="dashboard-error" role="alert">
          We couldn’t refresh your dashboard.{' '}
          {data
            ? 'Your last available figures are shown.'
            : 'Please try again.'}
          <button onClick={onRefresh}>
            Retry <RefreshCw size={13} />
          </button>
        </div>
      )}
      <div className="dashboard-hero-row" data-reveal="">
        <DashboardCard className="dashboard-revenue">
          <div className="dashboard-card-heading">
            <span>{revenueHistory ? 'Daily revenue' : 'Today’s revenue'}</span>
            <label className="dashboard-hero-date">
              <CalendarDays size={13} aria-hidden />
              <span aria-hidden>{format(new Date(`${revenueDate}T12:00:00`), 'dd MMM yyyy')}</span>
              <input
                aria-label="Revenue date"
                type="date"
                value={revenueDate}
                max={format(new Date(), 'yyyy-MM-dd')}
                onChange={({ currentTarget }) => {
                  if (currentTarget.value && currentTarget.validity.valid) {
                    onRevenueDateChange(currentTarget.value);
                  }
                }}
                onClick={(event) => {
                  if (!event.currentTarget.showPicker) return;
                  try {
                    event.currentTarget.showPicker();
                    event.preventDefault();
                  } catch {
                    // Let the native input handle clicks where showPicker is restricted.
                  }
                }}
              />
            </label>
          </div>
          <div className="dashboard-hero-body" aria-busy={revenueLoading} aria-live="polite">
            <div className="revenue-value">{value(revenue, revenueLoading, revenueUnavailable)}</div>
            <div className="revenue-footer">
              <div>
                <span>Invoices created</span>
                <strong>
                  {revenueLoading || revenueUnavailable ? '—' : bills.toLocaleString('en-IN')}{' '}
                  <span>bills</span>
                </strong>
              </div>
              <div>
                <span>Average bill</span>
                <strong>
                  {value(bills ? Number(revenue ?? 0) / bills : 0, revenueLoading, revenueUnavailable)}
                </strong>
              </div>
              <Link to="/billing/new" className="liquid-primary-button">
                <CirclePlus size={18} /> New sale <ArrowUpRight size={16} />
              </Link>
            </div>
          </div>
          {revenueHistory?.error && (
            <p className="dashboard-revenue-error" role="alert">
              Couldn’t load revenue for this date.{' '}
              <button type="button" onClick={revenueHistory.onRetry}>Retry</button>
            </p>
          )}
        </DashboardCard>
      </div>
      <div className="dashboard-content-grid">
        <DashboardCard className="dashboard-trend" data-reveal="">
          <div className="dashboard-section-heading">
            <div>
              <h2>Weekly report</h2>
            </div>
            <div
              className="liquid-segment"
              role="group"
              aria-label="Chart display"
            >
              <button
                aria-label="Area chart"
                aria-pressed={chartStyle === 'area'}
                onClick={() => setChartStyle('area')}
              >
                Area
              </button>
              <button
                aria-label="Line chart"
                aria-pressed={chartStyle === 'line'}
                onClick={() => setChartStyle('line')}
              >
                Line
              </button>
            </div>
          </div>
          <div className="trend-number">
            {value(data?.week_revenue)} <span>this week</span>
          </div>
          <div
            className="dashboard-chart"
            role="img"
            aria-label={
              unavailable
                ? 'Revenue is unavailable'
                : loading
                  ? 'Revenue chart is loading'
                  : `Revenue for the past week: ${currency(data?.week_revenue)}`
            }
          >
            {loading ? (
              <div className="liquid-skeleton chart-skeleton" />
            ) : chart.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart
                  data={chart}
                  margin={{ top: 12, right: 5, bottom: 0, left: 5 }}
                >
                  <defs>
                    <linearGradient
                      id="revenue-fill"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="var(--liquid-accent)"
                        stopOpacity={chartStyle === 'area' ? 0.3 : 0}
                      />
                      <stop
                        offset="100%"
                        stopColor="var(--liquid-accent)"
                        stopOpacity="0"
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    vertical={false}
                    stroke="var(--liquid-grid)"
                    strokeDasharray="3 6"
                  />
                  <XAxis
                    dataKey="day"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: 'var(--liquid-muted)', fontSize: 10 }}
                    dy={5}
                    minTickGap={15}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as {
                        day: string;
                        date?: string;
                        revenue: number;
                        bills?: number;
                      };
                      const label = row.date
                        ? format(
                            new Date(`${row.date}T12:00:00`),
                            'EEE, dd MMM',
                          )
                        : row.day;
                      return (
                        <div className="dashboard-chart-tooltip">
                          <span className="dashboard-chart-tooltip-label">
                            {label}
                          </span>
                          <strong>{currency(row.revenue)}</strong>
                          {typeof row.bills === 'number' && row.bills > 0 && (
                            <span>
                              {row.bills} bill{row.bills === 1 ? '' : 's'}
                            </span>
                          )}
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="var(--liquid-accent)"
                    strokeWidth={chartStyle === 'line' ? 3 : 2.5}
                    fill={
                      chartStyle === 'area' ? 'url(#revenue-fill)' : 'none'
                    }
                    dot={
                      chartStyle === 'line'
                        ? { r: 3, strokeWidth: 2, fill: 'var(--liquid-tooltip)' }
                        : false
                    }
                    activeDot={{
                      r: 5,
                      stroke: 'var(--liquid-tooltip)',
                      strokeWidth: 3,
                    }}
                    isAnimationActive={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="dashboard-chart-empty">
                <ChartNoAxesCombined size={25} />
                <p>
                  {unavailable
                    ? 'Revenue is unavailable. Refresh to try again.'
                    : 'No sales this week.'}
                </p>
              </div>
            )}
          </div>
        </DashboardCard>
        <div className="dashboard-utilities" data-reveal="">
      <div className="dashboard-financials">
        {[
          {
            label: 'To collect',
            amount: data?.outstanding_receivable,
            hint: 'Outstanding from customers',
            icon: ArrowDownLeft,
            tone: 'blue',
            path: '/customers',
          },
          {
            label: 'To pay',
            amount: data?.outstanding_payable,
            hint: 'Outstanding to suppliers',
            icon: ArrowUpRight,
            tone: 'amber',
            path: '/suppliers',
          },
        ].map((metric) => (
          <Link
            key={metric.label}
            to={metric.path}
            className="dashboard-metric-link"
            aria-label={`${metric.label}: ${loading || unavailable ? 'loading' : currency(metric.amount)}. ${metric.hint}`}
          >
            <DashboardCard
              className={`dashboard-metric metric-${metric.tone}`}
            >
              <div className={`dashboard-symbol tone-${metric.tone}`}>
                <metric.icon size={21} strokeWidth={1.6} />
              </div>
              <div>
                <span>{metric.label}</span>
                <strong>{value(metric.amount)}</strong>
              </div>
              <span className="metric-link" aria-hidden>
                <ArrowUpRight size={18} />
              </span>
            </DashboardCard>
          </Link>
        ))}
      </div>
      <div className="dashboard-section-heading dashboard-actions-title">
        <h2>Quick actions</h2>
      </div>
      <DashboardCard className="dashboard-quick-actions">
        {[
          {
            label: 'Create invoice',
            icon: ReceiptText,
            to: '/billing/new',
            tone: 'violet',
          },
          {
            label: 'Manage stock',
            icon: Package,
            to: '/inventory',
            tone: 'blue',
          },
          {
            label: 'Customers',
            icon: Users,
            to: '/customers',
            tone: 'violet',
          },
          {
            label: 'View reports',
            icon: Wallet,
            to: '/reports',
            tone: 'amber',
          },
        ].map((action) => (
          <Link to={action.to} key={action.label}>
            <div className={`dashboard-symbol tone-${action.tone}`}>
              <action.icon size={20} strokeWidth={1.6} />
            </div>
            <div>
              <strong>{action.label}</strong>
            </div>
            <ArrowUpRight size={15} className="quick-action-arrow" />
          </Link>
        ))}
      </DashboardCard>
        </div>
        <DashboardCard className="dashboard-activity" data-reveal="">
          <div className="dashboard-section-heading">
            <div>
              {recentCustomers.length > 0 && <div className="dashboard-customer-stack" aria-label="Recent customers">{recentCustomers.map(customer => <span key={customer} title={customer} aria-label={customer}>{customer.split(/\s+/).slice(0, 2).map(word => word[0]).join('').toUpperCase()}</span>)}</div>}
              <h2>Recent sales</h2>
            </div>
            <Link className="dashboard-text-link" to="/billing">
              All invoices <ArrowRight size={15} />
            </Link>
          </div>
          <div className="dashboard-sales-table">
            <div className="dashboard-sales-table-head">
              <span>INVOICE & CUSTOMER</span>
              <span>PAYMENT</span>
              <span>AMOUNT</span>
            </div>
            {loading ? (
              [0, 1, 2].map((i) => (
                <div className="liquid-skeleton sale-skeleton" key={i} />
              ))
            ) : data?.recent_sales?.length ? (
              data.recent_sales.slice(0, 5).map((sale) => (
                <Link to="/billing" key={sale.id} className="dashboard-sale">
                  <div className="sale-identity">
                    <div className="sale-icon">
                      <ReceiptText size={17} />
                    </div>
                    <div>
                      <strong>{sale.invoice_number || 'Invoice'}</strong>
                      <span>
                        {sale.customers?.name || 'Walk-in customer'}
                        {sale.created_at
                          ? ` · ${formatDistanceToNow(new Date(sale.created_at), { addSuffix: true })}`
                          : ''}
                      </span>
                    </div>
                  </div>
                  <span className="sale-payment">
                    {sale.payment_mode || 'Sale'}
                  </span>
                  <strong className="sale-amount">
                    {currency(sale.net_amount)} <ChevronRight size={14} />
                  </strong>
                </Link>
              ))
            ) : (
              <div className="dashboard-empty">
                <ReceiptText size={26} />
                <h3>
                  {unavailable ? 'Sales are unavailable.' : 'No sales yet'}
                </h3>
                <p>
                  {unavailable
                    ? 'Refresh the dashboard to try again.'
                    : 'Your latest sales will appear here.'}
                </p>
                {!unavailable && (
                  <Link to="/billing/new">
                    Create your first invoice <ArrowRight size={14} />
                  </Link>
                )}
              </div>
            )}
          </div>
        </DashboardCard>
        <div className="dashboard-stock-column" data-reveal="">
        <DashboardCard className="dashboard-attention">
          <div className="dashboard-section-heading">
            <div>
              <h2>Stock alerts</h2>
            </div>
            <ShieldCheck size={21} className="attention-shield" />
          </div>
          <div className="dashboard-stock-layout">
          <Link to="/inventory" className="dashboard-stock-visual" aria-label="Open inventory overview">
            <div className="dashboard-stock-image"><img src="/images/login-medical-products-realistic.png" alt="" loading="lazy" /></div>
            <span>Inventory overview <ArrowUpRight size={16} aria-hidden /></span>
          </Link>
          <div className="attention-items">
            {attention.map((item) => {
              const count = Number(item.count) || 0;
              const hasAlerts = !loading && !unavailable && count > 0;
              return (
                <Link
                  to={item.path}
                  className="attention-item"
                  key={item.label}
                >
                  <div className={`dashboard-symbol tone-${item.tone}`}>
                    <item.icon size={18} strokeWidth={1.7} />
                  </div>
                  <div>
                    <strong>{item.label}</strong>
                  </div>
                  <span
                    className={[
                      'attention-count',
                      `tone-${item.tone}`,
                      hasAlerts ? 'attention-count--active' : '',
                      !hasAlerts && !loading && !unavailable
                        ? 'attention-count--clear'
                        : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    {loading || unavailable ? '—' : count}
                  </span>
                  <ChevronRight size={13} />
                </Link>
              );
            })}
          </div>
          </div>
          <p className="attention-note">
            {alertTotal === 0 && !loading && !unavailable
              ? 'Stock is up to date.'
              : 'Review stock and expiry dates.'}
          </p>
        </DashboardCard>
          <nav className="dashboard-stock-shortcuts" aria-label="Stock alert shortcuts">
            <Link to="/purchases">Purchases <ArrowUpRight size={13} aria-hidden /></Link>
            <Link to="/billing" aria-label="Record: sales and invoices">Record <ArrowUpRight size={13} aria-hidden /></Link>
            <Link to="/reports">Reports <ArrowUpRight size={13} aria-hidden /></Link>
          </nav>
        </div>
      </div>
      <footer className="dashboard-brand-footer" data-reveal="">
        <p className="dashboard-brand-message">converting manual work into digital</p>
        <p className="dashboard-brand-credit">built with love Nexsyrus</p>
      </footer>
    </div>
  );
}

export const ClinicDashboard = () => {
  const [selectedDate, setSelectedDate] = useState('');
  const today = format(new Date(), 'yyyy-MM-dd');
  const revenueDate = selectedDate || today;
  const history = useClinicRevenueHistory(selectedDate);
  const { data, isLoading, isError, refetch } =
    useClinicDashboardData();
  return (
    <ClinicDashboardView
      data={data}
      loading={isLoading}
      error={isError}
      revenueDate={revenueDate}
      onRevenueDateChange={(date) => setSelectedDate(date === today ? '' : date)}
      revenueHistory={selectedDate ? {
        data: history.data,
        loading: history.isFetching && !history.data,
        error: history.isError,
        onRetry: () => { void history.refetch(); },
      } : undefined}
      onRefresh={() => {
        void refetch();
      }}
    />
  );
};
