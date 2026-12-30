import { useWork } from '@/workspace/work/context';
import { formatInr } from '@/lib/formatInr';
import { invoiceTotals } from '@/api/sales';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Printer, Eye, ArrowUpRight } from 'lucide-react-native';
import { useLocalSearchParams } from 'expo-router';
import {
  keyOf,
  api,
  day,
  date,
  isDay,
  money,
  useDelay,
  useGet,
  useJob,
  useRole,
  read,
  type Row,
} from './data';
import {
  Page,
  T,
  Line,
  Act,
  Field,
  Fields,
  Dialog,
  Problem,
  Pager,
  Status,
  Table,
  Badge,
  Tabs,
  go,
  grow,
  type Column,
  type Spec,
} from './ui';
import { printBill } from './files';
import { Stats } from './Metrics';
import { timestamp } from './dates';
const categories = ['rent', 'salary', 'utilities', 'supplies', 'maintenance', 'misc'];
const specs: Record<string, Spec[]> = {
  customers: [
    ['name', 'Name *'],
    ['phone', 'Phone *'],
    ['email', 'Email'],
    ['credit_limit', 'Credit limit (₹)', 'number'],
    ['pricing_mode', 'Default pricing', '', ['RETAIL', 'WHOLESALE']],
  ],
  suppliers: [
    ['name', 'Company name *'],
    ['gstin', 'GSTIN'],
    ['phone', 'Phone'],
    ['email', 'Email'],
    ['address', 'Address', 'area'],
  ],
  expenses: [
    ['category', 'Category', '', categories],
    ['description', 'Description'],
    ['amount', 'Amount *', 'number'],
    ['expense_date', 'Date', 'date'],
    ['payment_mode', 'Payment method', '', ['cash', 'upi', 'card', 'bank_transfer']],
  ],
};
const names = {
  customers: ['Customers', 'Add customer'],
  suppliers: ['Suppliers', 'Add supplier'],
  expenses: ['Expenses', 'Record expense'],
  sales: ['Sales & invoices', 'New invoice'],
  purchases: ['Purchases', 'New purchase'],
};
export function Directory({ kind }: { kind: keyof typeof names }) {
  const [title, add] = names[kind],
    sales = kind === 'sales',
    purchases = kind === 'purchases',
    expense = kind === 'expenses',
    customer = kind === 'customers';
  const [search, change] = useState(''),
    [page, setPage] = useState(1),
    [from, start] = useState(''),
    [to, end] = useState(''),
    [category, filter] = useState('All');
  const [form, set] = useState<Row>({}),
    [open, show] = useState(false),
    [invoice, select] = useState(''),
    job = useJob(),
    role = useRole(),
    term = useDelay(search);
  const { medicineId, customerId } = useLocalSearchParams<{ medicineId?: string; customerId?: string }>();
  const permissions=useWork().active?.permissions||[];
  const can = role==='SUPER_ADMIN'||
   ((sales||customer)&&permissions.includes('medical.pos.operate'))||
   ((purchases||kind==='suppliers')&&permissions.includes('medical.procurement.manage'));
  const params = {
    page,
    limit: 25,
    q: term.trim() || undefined,
    from: timestamp(from),
    to: timestamp(to, true),
    category: category === 'All' ? undefined : category,
    medicine_id: sales ? medicineId : undefined,
    customer_id: sales ? customerId : undefined,
  };
  const invalidDates = !!((from && !params.from) || (to && !params.to) || (from && to && to < from));
  const list = useQuery({
    enabled: !invalidDates,
    queryKey: ['directory', kind, params],
    queryFn: async ({ signal }) => (await api.get('/' + kind, { params, signal })).data,
  });
  const summary = useGet('/expenses/summary', undefined, expense);
  const detail = useGet('/sales/' + invoice, undefined, !!invoice);
  const rows: Row[] = list.data?.data || [],
    total = list.data?.pagination?.total ?? rows.length;
  const create = () =>
    job.run(
      async () => {
        const payload: Row = Object.fromEntries(
          Object.entries(form).filter(([, v]) => String(v).trim() !== ''),
        );
        if (expense) {
          if (!(Number(payload.amount) > 0) || !isDay(payload.expense_date))
            throw Error('Enter a positive amount and a date.');
          payload.amount = Number(payload.amount);
        } else {
          if (payload.email && !/^\S+@\S+\.\S+$/.test(payload.email))
            throw Error('Enter a valid email address.');
          if (!payload.name?.trim()) throw Error('Name is required.');
          if ((customer || payload.phone) && !/^[6-9]\d{9}$/.test(payload.phone))
            throw Error('Enter a valid 10-digit phone number.');
          if (customer) {
            payload.credit_limit = Number(payload.credit_limit || 0);
            if (!Number.isFinite(payload.credit_limit) || payload.credit_limit < 0)
              throw Error('Enter a valid credit limit.');
            if (!payload.pricing_mode) payload.pricing_mode = 'RETAIL';
          }
        }
        await api.post('/' + kind, payload);
      },
      title + ' saved',
      () => {
        show(false);
        setPage(1);
      },
    );
  const openNew = () => {
    if (sales || purchases) return go(sales ? '/billing/new' : '/purchases/new');
    job.clear();
    set(
      expense
        ? { category: 'misc', expense_date: day(), payment_mode: 'cash' }
        : customer
          ? { pricing_mode: 'RETAIL' }
          : {},
    );
    show(true);
  };
  const print = (id: string) => job.run(async () => printBill(await read('/sales/' + id)));
  const columns: Column<Row>[] = sales
    ? [
        ['Invoice', (r) => r.invoice_number],
        ['Date', (r) => date(r.created_at)],
        ['Customer', (r) => r.customers?.name || 'Walk-in'],
        ['Payment', (r) => r.payment_mode?.toUpperCase()],
        ['Amount', (r) => money(r.final_amount ?? r.net_amount)],
        [
          'Status',
          (r) => (
            <Badge tone={r.is_return ? 'danger' : 'success'}>{r.is_return ? 'Return' : r.payment_status || 'Paid'}</Badge>
          ),
        ],
        [
          'Actions',
          (r) => (
            <Line>
              <Act
                label={'View invoice ' + r.invoice_number}
                only
                icon={Eye}
                compact
                kind="outline"
                onPress={() => select(keyOf(r))}
              />
              <Act
                label="Reprint"
                only
                icon={Printer}
                compact
                kind="outline"
                disabled={job.pending}
                onPress={() => print(keyOf(r))}
              />
            </Line>
          ),
          1.3,
        ],
      ]
    : purchases
      ? [
          ['Invoice', (r) => r.invoice_number],
          [
            'Supplier',
            (r) =>
              r.suppliers?.name || r.supplier_name || (r.supplier_id ? 'Unknown supplier' : 'Direct inward'),
          ],
          ['Invoice date', (r) => date(r.invoice_date || r.created_at)],
          ['Received', (r) => date(r.received_date || r.created_at)],
          ['Total', (r) => formatInr(r.total_amount ?? r.net_amount)],
          [
            'Status',
            (r) => (
              <Badge>
                {['PENDING', 'DRAFT'].includes(r.status?.toUpperCase()) ? 'Pending' : 'Completed'}
              </Badge>
            ),
          ],
        ]
      : expense
        ? [
            ['Date', (r) => date(r.expense_date || r.date)],
            ['Category', (r) => r.category],
            ['Description', (r) => r.description, 2],
            ['Amount', (r) => formatInr(r.amount)],
            ['Paid via', (r) => r.payment_mode?.toUpperCase()],
          ]
        : customer
          ? [
              ['Name', (r) => r.name, 1.25],
              ['Phone', (r) => r.phone],
              ['Pricing', (r) => (r.pricing_mode === 'WHOLESALE' ? 'Wholesale' : 'Retail')],
              ['Credit limit', (r) => formatInr(r.credit_limit)],
              ['Due balance', (r) => formatInr(r.outstanding_balance ?? r.credit_balance)],
            ]
          : [
              ['Company', (r) => r.name, 1.25],
              ['GSTIN', (r) => r.gstin],
              ['Phone', (r) => r.phone],
              ['Email', (r) => r.email],
              [
                'Status',
                (r) => (
                  <Badge tone={r.is_active === false ? 'warning' : 'success'}>
                    {r.is_active === false ? 'Inactive' : 'Active'}
                  </Badge>
                ),
              ],
            ];
  if (!expense && !sales)
    columns.push([
      '',
      (r) => (
        <Act
          label="Details"
          icon={ArrowUpRight}
          compact
          kind="quiet"
          onPress={() => go('/' + (customer ? 'patients' : kind) + '/' + keyOf(r))}
        />
      ),
    ]);
  const sale = detail.data,
    totals = invoiceTotals(rows);
  return (
    <Page
      title={title}
      subtitle={
        sales
          ? 'View invoices, payments, and sales history.'
          : purchases
            ? 'Supplier invoices and inward stock — commit from the purchase screen.'
            : expense
              ? 'Clinic operating costs — cash, UPI, and card outflows.'
              : customer
                ? 'Walk-in and registered buyers — credit balance is tracked at billing.'
                : 'Distributors linked to purchase inward and GST.'
      }
      actions={
        can && (
          <Act kind={sales || purchases ? 'solid' : 'outline'} label={add} icon={Plus} onPress={openNew} />
        )
      }
    >
      {sales && (
        <Stats
          items={[
            ['Billed on this page', money(totals.billed)],
            ['Received on this page', money(totals.received)],
            ['Outstanding on this page', money(totals.pending)],
          ]}
        />
      )}
      {purchases && (
        <Stats
          items={[
            ['Purchases in this view', total],
            [
              'Inward value on this page',
              formatInr(rows.reduce((sum, r) => sum + Number(r.total_amount ?? r.net_amount ?? 0), 0)),
            ],
            [
              'Unpaid bills on this page',
              rows.filter(
                (r) => r.supplier_id && String(r.payment_status || 'unpaid').toLowerCase() !== 'paid',
              ).length,
            ],
          ]}
        />
      )}
      {expense && summary.data && (
        <Stats items={[['Total logged (all periods)', formatInr(summary.data.grand_total)]]} />
      )}
      <Line>
        <Field
          style={{ ...grow, minWidth: 184 }}
          label=""
          placeholder={sales ? 'Search invoice, customer, payment…' : 'Search ' + title.toLowerCase() + '…'}
          value={search}
          onChange={(v) => {
            change(v);
            setPage(1);
          }}
        />
        {sales && (
          <>
            <Field
              style={{ flexGrow: 1 }}
              label="From date"
              value={from}
              placeholder="YYYY-MM-DD"
              onChange={(v) => {
                start(v);
                setPage(1);
              }}
            />
            <Field
              style={{ flexGrow: 1 }}
              label="To date"
              value={to}
              placeholder="YYYY-MM-DD"
              onChange={(v) => {
                end(v);
                setPage(1);
              }}
            />
          </>
        )}
      </Line>
      {expense && (
        <Tabs
          items={['All', ...categories]}
          value={category}
          onChange={(v) => {
            filter(v);
            setPage(1);
          }}
        />
      )}
      {invalidDates && <Problem error="Use YYYY-MM-DD and check the date range." />}
      {!open && <Problem error={job.error} />}
      <Status query={list}>
        <Table
          data={rows}
          columns={columns}
          empty={
            term
              ? 'No search results'
              : expense
                ? 'No expenses recorded. Tap Record expense to log clinic costs.'
                : sales
                  ? 'No invoices yet.'
                  : purchases
                    ? 'No purchases yet.'
                    : 'No ' + kind + ' yet.'
          }
        />
        {!rows.length && term !== '' && (
          <Act
            kind="quiet"
            label="Clear search"
            onPress={() => {
              change('');
              setPage(1);
            }}
          />
        )}
        {!rows.length && !term && (sales || purchases) && can && (
          <Act
            label={sales ? 'Start a sale in POS' : 'Record inward stock'}
            style={{ alignSelf: 'center' }}
            onPress={openNew}
          />
        )}
        <Line style={{ justifyContent: 'space-between' }}>
          <T muted size={12}>
            {total ? (page - 1) * 25 + 1 + '–' + Math.min(total, page * 25) + ' of ' + total : '0 records'}
          </T>
          <Pager page={page} pages={Math.ceil(total / 25)} setPage={setPage} />
        </Line>
      </Status>
      <Dialog
        title={add}
        maxWidth={512}
        open={open}
        close={() => show(false)}
        footer={
          <Act
            busy={job.pending}
            onPress={create}
            label={
              kind === 'customers' ? 'Save customer' : kind === 'suppliers' ? 'Save supplier' : 'Save expense'
            }
          />
        }
      >
        <Fields spec={specs[kind]} values={form} set={set} />
        <Problem error={job.error} />
      </Dialog>
      <Dialog title={'Invoice ' + (sale?.invoice_number || '')} open={!!invoice} close={() => select('')}>
        <Status query={detail}>
          {sale && (
            <>
              <T>
                {date(sale.created_at)} · {sale.payment_mode}
              </T>
              <Table
                data={sale.sale_items || []}
                columns={[
                  ['Medicine', (r) => r.medicines?.name],
                  ['Batch', (r) => r.medicine_batches?.batch_number],
                  ['Qty', (r) => r.quantity],
                  ['Rate', (r) => money(r.mrp)],
                  ['Discount', (r) => r.discount_pct + '%'],
                ]}
              />
              <T bold>
                Total {money(sale.net_amount)} · {sale.is_return ? 'Refunded' : 'Paid'} {money(Math.abs(Number(sale.paid_amount || 0)))}
                {Number(sale.balance_due) > 0 && ' · Balance ' + money(sale.balance_due)}
              </T>
              <Problem error={job.error} />
              <Act label="Print invoice" icon={Printer} onPress={() => print(invoice)} busy={job.pending} />
              <Act
                label="Sale details"
                kind="outline"
                onPress={() => {
                  select('');
                  go('/sales/' + invoice);
                }}
              />
            </>
          )}
        </Status>
      </Dialog>
    </Page>
  );
}
