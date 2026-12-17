import React, { useState } from 'react';
import { View } from 'react-native';
import {
  Bell,
  Building2,
  CalendarClock,
  Clock3,
  Wallet,
  ChevronRight,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react-native';
import { Page, Col, T, Line, Status, Field, Badge, grow, useSpace, Tabs, Panel } from '../ui';
import { useDelay, type Row } from '../data';
import { Stats } from '../Metrics';
import { Interaction } from '../Interaction';
import { amount, revenueCoverage } from './model';
import { Edit } from './Forms';
import { useResource } from './api';
import { Facts, Jump, Records, Scope, Section, Split, type ScopeData } from './Display';

export function Overview() {
  return (
    <Page title="Owner overview" subtitle="Business performance and team activity">
      <Scope dates>{(scope) => <Dashboard {...scope} />}</Scope>
    </Page>
  );
}
function Dashboard({ params, businesses, business, branch }: ScopeData) {
  const { c, theme, small } = useSpace();
  const query = useResource('/owner/dashboard', params, true, 60000);
  const b = query.data?.business_metrics,
    team = query.data?.employee_metrics;
  const coverage = revenueCoverage(businesses, business, b?.hospital_revenue_available);
  const tasks: [LucideIcon, string, string, string][] = [
    [
      CalendarClock,
      'Leave requests',
      String(team?.pending_leave_requests ?? '—') + ' pending',
      'leaves',
    ],
    [Clock3, 'Attendance', String(team?.checked_in_now ?? '—') + ' checked in', 'attendance'],
    [Wallet, 'Payroll', amount(team?.pending_salaries_paise) + ' due', 'payroll'],
    [Bell, 'Notifications', 'Open inbox', 'notifications'],
  ];
  return (
    <Status query={query}>
      {!businesses.length && (
        <Jump
          path="/owner/businesses"
          label="Add your first business"
          detail="Set up a hospital or medical store and its first branch."
        />
      )}
      {b && team && (
        <>
          <Panel
            style={{
              backgroundColor: c.primaryLight,
              borderColor: c.primaryLight,
              padding: small ? theme.spacing.lg : theme.spacing.xxl,
            }}
          >
            <Line>
              <Building2 size={18} color={c.primary} />
              <T bold color={c.primary} style={grow}>
                {business?.name || 'All businesses'}
                {branch ? ' · ' + branch.name : ''}
              </T>
              <Interaction
                label="Manage businesses"
                href="/owner/businesses"
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <T size={13} bold color={c.primary}>
                  Manage businesses
                </T>
              </Interaction>
            </Line>
            <Line style={{ alignItems: 'flex-start', gap: theme.spacing.lg }}>
              {(
                [
                  ['Net profit', coverage === 'unavailable' ? null : b.net_profit_paise],
                  ['Revenue', coverage === 'unavailable' ? null : b.combined_revenue_paise],
                  ['Expenses', b.total_expenses_paise],
                  ['Salary expense', b.salary_expenses_paise],
                ] as const
              ).map(([name, value], i) => (
                <Col
                  key={name}
                  style={{ flexGrow: 1, flexBasis: small ? '41%' : '20%', gap: theme.spacing.xs }}
                >
                  <T size={13}>{name}</T>
                  <T bold size={small ? 17 : i ? 21 : 26} style={{ fontVariant: ['tabular-nums'] }}>
                    {amount(value)}
                  </T>
                </Col>
              ))}
            </Line>
            {coverage !== 'full' && (
              <T size={12}>
                {coverage === 'partial'
                  ? 'Profit includes hospital expenses. Revenue covers medical sales only.'
                  : 'Hospital revenue and profit are unavailable.'}
              </T>
            )}
          </Panel>
          <Split>
            <Section
              title="Team today"
              action={<Badge>{team.active_employees} active across organization</Badge>}
            >
              {(
                [
                  ['Present', 'present_today', 'success'],
                  ['Absent', 'absent_today', 'danger'],
                  ['On leave', 'on_leave_today', 'accent'],
                  ['Late arrivals', 'late_arrivals_today', 'warning'],
                ] as const
              ).map(([label, key, tone]) => (
                <Col key={key} style={{ gap: theme.spacing.xs }}>
                  <Line>
                    <T style={grow} size={13}>
                      {label}
                    </T>
                    <T size={14} bold>
                      {team[key] ?? '—'}
                    </T>
                  </Line>
                  <View
                    style={{
                      backgroundColor: c[(tone + 'Light') as 'successLight'],
                      height: theme.spacing.sm,
                      borderRadius: theme.radius.pill,
                    }}
                  >
                    <View
                      style={{
                        backgroundColor: c[tone],
                        width: `${Math.min(100, (100 * (team[key] || 0)) / Math.max(1, team.active_employees || 0))}%`,
                        height: '100%',
                        borderRadius: theme.radius.pill,
                      }}
                    />
                  </View>
                </Col>
              ))}
              <Jump
                path="/owner/employees"
                label="Employee directory"
                detail={team.hospital_employees + ' hospital · ' + team.medical_employees + ' medical'}
              />
            </Section>
            <Section title="Daily tasks">
              {business && (
                <T muted size={12}>
                  Leave requests and payroll totals cover the organization.
                </T>
              )}
              {tasks.map(([Icon, name, detail, url]) => (
                <Interaction
                  key={url}
                  href={'/owner/' + url}
                  label={name}
                  style={{ borderTopWidth: 1, borderColor: c.border, paddingVertical: theme.spacing.md }}
                  activeStyle={{ backgroundColor: c.primaryLight }}
                >
                  <Line>
                    <Icon size={18} color={c.primary} />
                    <T bold size={13} style={grow}>
                      {name}
                    </T>
                    <T size={13} muted>
                      {detail}
                    </T>
                    <ChevronRight color={c.primary} size={16} />
                  </Line>
                </Interaction>
              ))}
            </Section>
          </Split>
          <Split>
            <Section title="Organization">
              <Facts
                row={{ ...b, ...team }}
                keys={['total_businesses', 'total_branches', 'total_employees']}
              />
            </Section>
            <Section title="Organization payroll this month">
              <Facts
                row={team}
                keys={[
                  'monthly_payroll_amount_paise|Total payroll',
                  'paid_salaries_paise|Paid',
                  'pending_salaries_paise|Pending',
                ]}
              />
            </Section>
          </Split>
          <Split>
            <Jump
              path="/owner/finance"
              label="Financial summary"
              detail="Collections, expenses and outstanding balances"
            />
            <Jump path="/owner/reports" label="Owner reports" detail="Preview and export 17 reports" />
            <Jump
              path="/owner/hospitals"
              label="Hospitals"
              detail={
                b.total_hospitals +
                (b.total_hospitals === 1 ? ' hospital' : ' hospitals') +
                ' · Staff and schedules'
              }
            />
            <Jump
              path="/owner/medical"
              label="Medical stores"
              detail={
                b.total_medical_stores +
                (b.total_medical_stores === 1 ? ' store' : ' stores') +
                ' · Sales and inventory'
              }
            />
          </Split>
        </>
      )}
    </Status>
  );
}
export function Medical() {
  return (
    <Page title="Medical stores" subtitle="Sales, procurement and stock valuation">
      <Scope dates type="MEDICAL">
        {(s) => <StoreSummary params={s.params} />}
      </Scope>
    </Page>
  );
}
function StoreSummary({ params }: { params: Row }) {
  const q = useResource('/owner/medical/overview', params),
    d = q.data;
  return (
    <Status query={q}>
      {d && (
        <>
          <Stats
            items={[
              ['Sales today', amount(d.today_sales_paise), d.today_bills_count + ' bills'],
              ['Monthly sales', amount(d.monthly_sales_paise)],
              ['Period profit', amount(d.period_profit_paise)],
              ['Inventory cost', amount(d.inventory_valuation?.cost_value_paise)],
            ]}
          />
          <Split>
            <Section title="Trading summary">
              <Facts
                row={d}
                keys={[
                  'period_gross_revenue_paise',
                  'period_returns_paise',
                  'period_net_revenue_paise',
                  'period_cogs_paise',
                  'period_purchase_expenses_paise',
                  'period_operating_expenses_paise',
                  'period_profit_paise',
                ]}
              />
            </Section>
            <Section title="Stock & balances">
              <Facts
                row={{ ...d, ...d.inventory_valuation }}
                keys={[
                  'cost_value_paise',
                  'mrp_value_paise',
                  'low_stock_medicines_count',
                  'near_expiry_medicines_count',
                  'customer_outstanding_receivables_paise',
                  'supplier_outstanding_payables_paise',
                ]}
              />
            </Section>
          </Split>
          <Section title="Medical businesses">
            <Records rows={d.businesses} columns={['name', 'code', 'city', 'status']} />
          </Section>
          <Jump label="Open Medical POS" detail="Uses your signed-in clinic" path="/dashboard" />
        </>
      )}
    </Status>
  );
}
export function Notifications() {
  const [tab, set] = useState('Unread');
  return (
    <Page
      title="Notifications"
      subtitle="Internal alerts across the organization"
      actions={
        <Edit
          label="Scan for alerts"
          icon={RefreshCw}
          kind="solid"
          path="/owner/notifications/scan"
          note="Check attendance, stock, pending payroll and expiring plans."
          message={(r) => r.notifications_processed + ' alerts processed.'}
        />
      }
    >
      <Line>
        <View style={grow}>
          <Tabs items={['Unread', 'Read', 'All']} value={tab} onChange={set} />
        </View>
        <Edit
          label="Mark all read"
          path="/owner/notifications/read-all"
          note="Mark all alerts across every business as read?"
        />
      </Line>
      <Scope branch={false}>
        {(s) => <Inbox params={{ ...s.params, is_read: tab === 'All' ? undefined : tab === 'Read' }} />}
      </Scope>
    </Page>
  );
}
function Inbox({ params }: { params: Row }) {
  const q = useResource<Row[]>('/owner/notifications', { ...params, limit: 200 });
  return (
    <Status query={q}>
      <Records
        rows={q.data}
        empty="No alerts in this view"
        columns={[
          'title',
          'message',
          'severity',
          'created_at',
          ['State', (r) => (r.is_read ? 'Read' : 'Unread')],
        ]}
        inline={(r) =>
          !r.is_read && (
            <Edit
              compact
              label="Mark read"
              method="patch"
              path={'/owner/notifications/' + r.id + '/read'}
              note={r.title}
            />
          )
        }
      />
    </Status>
  );
}
export function ActivityLog() {
  const [action, set] = useState(''),
    [table, filter] = useState('');
  const q = useResource<Row[]>('/owner/activity', {
    action: useDelay(action) || undefined,
    table: useDelay(table) || undefined,
    limit: 200,
  });
  return (
    <Page title="Activity log" subtitle="Latest 200 matching audit events">
      <Line>
        <Field label="Action" value={action} onChange={set} style={{ flexGrow: 1 }} />
        <Field label="Table" value={table} onChange={filter} style={{ flexGrow: 1 }} />
      </Line>
      <Status query={q}>
        <Records
          rows={q.data}
          columns={['action', 'table_name', 'created_at']}
          title={(r) => r.action}
          details={(r) => (
            <Facts row={r} keys={['user_id', 'record_id', 'created_at', 'old_data', 'new_data']} />
          )}
        />
      </Status>
    </Page>
  );
}
