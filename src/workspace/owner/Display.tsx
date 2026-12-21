import React, { createContext, useContext, useState, type ReactNode } from 'react';
import { View, type ViewStyle } from 'react-native';
import { ArrowUpRight, ChevronRight, Download } from 'lucide-react-native';
import {
  Act,
  Badge,
  Col,
  Dialog,
  Empty,
  Field,
  Line,
  Pager,
  Panel,
  Problem,
  Reveal,
  Status,
  T,
  Table,
  grow,
  useSpace,
} from '../ui';
import { Interaction } from '../Interaction';
import { date, day, formatTime12, isDay, money, useJob, type Row } from '../data';
import { amount, human, select, type Option } from './model';
import { download, useResource } from './api';
import { Picker } from './Forms';
import { parseColumnSpec } from '../tableLayout';

export function display(key: string, v: unknown): string {
  if (v == null || v === '') return '—';
  if (key.endsWith('_paise')) return amount(v);
  if (key === 'amount' || key.endsWith('_inr')) return money(v);
  if (typeof v === 'boolean' || key.startsWith('is_')) return v ? 'Yes' : 'No';
  if (Array.isArray(v))
    return (
      v
        .map((item) =>
          typeof item === 'object'
            ? Object.entries(item)
                .map(([k, x]) => human(k) + ' ' + display(k, x))
                .join(' · ')
            : human(String(item)),
        )
        .join(', ') || '—'
    );
  if (typeof v === 'object')
    return (
      Object.entries(v)
        .map(([k, x]) => human(k) + ' ' + display(k, x))
        .join(' · ') || '—'
    );
  if (/_at$/.test(key) && !isNaN(+new Date(String(v))))
    return new Date(String(v)).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  if (/(?:_time|^time)$/.test(key) && typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(v.trim()))
    return formatTime12(v);
  if (/^\d{4}-\d{2}-\d{2}/.test(String(v))) return date(String(v).slice(0, 10));
  return /^[A-Z]+(_[A-Z]+)+$/.test(String(v)) ? human(String(v)) : String(v);
}
export function State({ value }: { value: string }) {
  const tone = /^(ACTIVE|PRESENT|PAID|COMPLETED|FINALIZED|APPROVED|CHECKED_IN)$/i.test(value)
    ? 'success'
    : /^(REJECTED|ABSENT|REVERSED|INACTIVE|RESIGNED|UNPAID|CANCELLED|NO_SHOW)$/i.test(value)
      ? 'danger'
      : /PENDING|PARTIALLY|LATE|SKIPPED/i.test(value)
        ? 'warning'
        : 'primary';
  return <Badge tone={tone}>{human(value)}</Badge>;
}

type Column = string | [string, (r: Row) => ReactNode, number?];
function column(col: Column): [string, (r: Row) => ReactNode, number?] {
  if (typeof col !== 'string') return col;
  const { key, title, weight } = parseColumnSpec(col);
  return [
    title || human(key),
    (r) => {
      if (key.endsWith('status') && r[key]) return <State value={r[key]} />;
      return display(key, r[key]);
    },
    weight,
  ];
}
export function Facts({ row, keys }: { row?: Row | null; keys?: Column[] }) {
  const { c, theme } = useSpace();
  if (!row) return <Empty text="No information available" />;
  return (
    <Col style={{ gap: 0 }}>
      {(keys || Object.keys(row)).map((k) => {
        const [name, read] = column(k);
        const value = read(row);
        return (
          <Line
            key={name}
            style={{
              borderBottomWidth: 1,
              borderColor: c.border,
              paddingVertical: theme.spacing.sm,
              justifyContent: 'space-between',
            }}
          >
            <T muted size={13} style={{ flexBasis: '41%', flexGrow: 1 }}>
              {name}
            </T>
            {React.isValidElement(value) ? (
              value
            ) : (
              <T
                size={13}
                bold
                style={{
                  flexBasis: '50%',
                  flexGrow: 1,
                  textAlign: 'right',
                  fontVariant: ['tabular-nums'],
                }}
              >
                {value ?? '—'}
              </T>
            )}
          </Line>
        );
      })}
    </Col>
  );
}

export function Records({
  rows = [],
  columns,
  empty = 'No matching records',
  details,
  title,
  action = 'View',
  inline,
  actionsWeight,
  drawer = false,
}: {
  rows?: Row[];
  columns: Column[];
  empty?: string;
  details?: (r: Row) => ReactNode;
  title?: (r: Row) => string;
  action?: string;
  inline?: (r: Row) => ReactNode;
  actionsWeight?: number;
  drawer?: boolean;
}) {
  const { wide, c, theme } = useSpace();
  const [selected, set] = useState<Row>(),
    [index, turn] = useState(1);
  const pages = Math.ceil(rows.length / 12),
    page = Math.min(index, pages || 1);
  const cols = columns.map(column);
  const summary = cols.slice(1).filter(([label], i) => !details || i < 4 || /status/i.test(label));
  const current = selected?.id ? rows.find((r) => r.id === selected.id) : selected;
  function actions(r: Row) {
    if (!details) {
      return <View style={{ minWidth: 0, maxWidth: '100%' }}>{inline?.(r)}</View>;
    }
    return (
      <Line style={{ gap: 6, minWidth: 0, maxWidth: '100%' }}>
        {inline && <View style={{ flexShrink: 1, minWidth: 0, maxWidth: '100%' }}>{inline(r)}</View>}
        <Act label={action} compact icon={ChevronRight} kind="soft" onPress={() => set(r)} />
      </Line>
    );
  }
  if (!rows.length) return <Empty text={empty} />;
  return (
    <>
      {wide ? (
        <Table
          data={rows}
          columns={details || inline ? [...cols, ['Actions', actions, actionsWeight ?? (inline ? 2.2 : 1.1)]] : cols}
        />
      ) : (
        <Col style={{ gap: 0 }}>
          {rows.slice((page - 1) * 12, page * 12).map((r, i) => {
            const first = cols[0][1](r);
            return (
              <Col
                key={r.id || i}
                style={{
                  gap: theme.spacing.sm,
                  paddingVertical: theme.spacing.md,
                  borderBottomWidth: 1,
                  borderColor: c.border,
                }}
              >
                <Line style={{ justifyContent: 'space-between' }}>
                  {React.isValidElement(first) ? (
                    first
                  ) : (
                    <T bold style={grow}>
                      {first}
                    </T>
                  )}
                  {details && !inline && actions(r)}
                </Line>
                {summary.map(([label, render]) => {
                  const value = render(r);
                  return (
                    <Line key={label} style={{ justifyContent: 'space-between' }}>
                      <T size={12} muted>
                        {label}
                      </T>
                      {React.isValidElement(value) ? (
                        value
                      ) : (
                        <T style={{ ...grow, textAlign: 'right' }} size={13}>
                          {value}
                        </T>
                      )}
                    </Line>
                  );
                })}
                {inline && actions(r)}
              </Col>
            );
          })}
          {pages > 1 && <Pager page={page} pages={pages} setPage={turn} />}
        </Col>
      )}
      {current && details && (
        <Dialog title={title?.(current) || 'Record details'} drawer={drawer} close={() => set(undefined)} maxWidth={760}>
          {details(current)}
        </Dialog>
      )}
    </>
  );
}
const SplitRow = createContext(false);

export function Split({ children }: { children: ReactNode }) {
  const { wide, theme } = useSpace();
  return (
    <SplitRow.Provider value={wide}>
      <Line style={{ alignItems: wide ? 'stretch' : 'flex-start', gap: theme.spacing.lg }}>
        {React.Children.map(
          children,
          (child) =>
            child && (
              <View style={{ flexBasis: wide ? '46%' : '100%', flexGrow: 1, minWidth: 0 }}>{child}</View>
            ),
        )}
      </Line>
    </SplitRow.Provider>
  );
}
export function Section({
  title,
  action,
  style,
  children,
}: {
  title: string;
  action?: ReactNode;
  style?: ViewStyle;
  children: ReactNode;
}) {
  const stretched = useContext(SplitRow);
  return (
    <Panel style={{ ...(stretched ? { flexGrow: 1 } : null), ...style }}>
      <Line>
        <T bold size={16} style={grow}>
          {title}
        </T>
        {action}
      </Line>
      {children}
    </Panel>
  );
}
export function Jump({ path, label, detail }: { path: string; label: string; detail?: string }) {
  const { c, theme } = useSpace();
  return (
    <Interaction
      href={path}
      label={label}
      activeStyle={{ backgroundColor: c.primaryLight }}
      style={{
        padding: theme.spacing.md,
        borderRadius: theme.radius.input,
        borderWidth: 1,
        borderColor: c.border,
      }}
    >
      <Line style={{ flexWrap: 'nowrap' }}>
        <Col style={{ ...grow, gap: theme.spacing.xs }}>
          <T bold size={14}>
            {label}
          </T>
          {!!detail && (
            <T muted size={12}>
              {detail}
            </T>
          )}
        </Col>
        <ArrowUpRight size={18} color={c.primary} />
      </Line>
    </Interaction>
  );
}
export function Export({
  path,
  name,
  params,
  formats = ['pdf'],
}: {
  path: string;
  name: string;
  params?: Row;
  formats?: ('json' | 'pdf' | 'csv' | 'xlsx')[];
}) {
  const job = useJob();
  return (
    <Col>
      <Line>
        {formats.map((f) => (
          <Act
            key={f}
            icon={Download}
            label={f.toUpperCase()}
            kind="outline"
            compact
            disabled={job.pending}
            onPress={() =>
              job.run(() =>
                download(path, name, f, formats.length > 1 ? { ...params, format: f } : params),
              )
            }
          />
        ))}
      </Line>
      <Problem error={job.error} />
    </Col>
  );
}
export function OptionsFilter({
  label,
  options,
  value,
  change,
  empty,
}: {
  label: string;
  options: Option[];
  value?: string;
  change: (s: string) => void;
  empty?: string;
}) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 170 }}>
      <Picker label={label} options={options} value={value} empty={empty || 'All'} onChange={change} />
    </View>
  );
}
export function EmployeeFilter({ value, change }: { value?: string; change: (s: string) => void }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 200 }}>
      <Picker label="Employee" staff value={value} empty="All employees" onChange={change} />
    </View>
  );
}
export const options = (rows: Row[] = [], name = 'name', id = 'id') =>
  rows.map((r) => ({ value: r[id], label: String(r[name]) }));
export const active = (rows: Row[] = []) => rows.filter((b) => b.is_active);
export function locationFields(businesses: Row[], d: Row, required = false) {
  const business = businesses.find((b) => b.id === d.business_id);
  return [
    select('business_id', 'Business', options(active(businesses)), required, {
      clear: ['branch_id', 'role', 'additional_roles'],
    }),
    select('branch_id', 'Branch', options(active(business?.branches)), false, {
      when: (r) => !!r.business_id,
      nullable: true,
    }),
  ];
}
export type ScopeData = { businesses: Row[]; business?: Row; branch?: Row; params: Row; location: Row };
export function Scope({
  children,
  dates = false,
  branch = true,
  type,
  required = false,
  range = true,
}: {
  children: (scope: ScopeData) => ReactNode;
  dates?: boolean;
  branch?: boolean;
  type?: string;
  required?: boolean;
  range?: boolean;
}) {
  const all = useResource<Row[]>('/owner/businesses'),
    ctx = useResource('/owner/businesses/active');
  const [choice, choose] = useState<string>(),
    [site, assign] = useState<string>();
  const [from, start] = useState(day().slice(0, 7) + '-01'),
    [to, end] = useState(day());
  const businesses = (all.data || []).filter((b) => !type || b.business_type === type);
  const business =
    businesses.find((b) => b.id === (choice ?? ctx.data?.active_business_id)) ||
    (required ? businesses[0] : undefined);
  const branches: Row[] = business?.branches || [];
  const selected = branch
    ? branches.find((b) => b.id === (site ?? ctx.data?.active_branch_id))
    : undefined;
  const location = { business_id: business?.id, branch_id: selected?.id };
  const valid = !dates || (isDay(to) && (!range || (isDay(from) && from <= to)));
  const params = {
    ...location,
    ...(dates ? (range ? { from_date: from, to_date: to } : { date: to }) : {}),
  };
  return (
    <Status query={all}>
      <Status query={ctx}>
        <Line style={{ alignItems: 'flex-start' }}>
          <View style={{ flexGrow: 1, flexBasis: 190 }}>
            <Picker
              label={type === 'HOSPITAL' ? 'Hospital' : 'Business'}
              options={options(businesses)}
              empty={required ? undefined : 'All businesses'}
              value={business?.id}
              onChange={(id) => {
                choose(id);
                assign('');
              }}
            />
          </View>
          {branch && business && (
            <OptionsFilter
              label="Branch"
              empty="All branches"
              options={options(branches)}
              value={selected?.id}
              change={assign}
            />
          )}
          {dates && range && (
            <Field
              label="From"
              placeholder="YYYY-MM-DD"
              value={from}
              onChange={start}
              style={{ flexBasis: 150, flexGrow: 1 }}
            />
          )}
          {dates && (
            <Field
              label={range ? 'Through' : 'Date'}
              placeholder="YYYY-MM-DD"
              value={to}
              onChange={end}
              style={{ flexBasis: 150, flexGrow: 1 }}
            />
          )}
        </Line>
        {!valid ? (
          <Problem error="Choose a valid date range." />
        ) : required && !business ? (
          <Jump path="/owner/businesses" label="Set up a business" />
        ) : (
          <Reveal key={JSON.stringify(params)}>
            <Col>{children({ businesses, business, branch: selected, params, location })}</Col>
          </Reveal>
        )}
      </Status>
    </Status>
  );
}
