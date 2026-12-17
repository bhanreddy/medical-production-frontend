import React, { useState } from 'react';

import { FileBarChart } from 'lucide-react-native';
import { Act, Line, Page, Panel, Status, T, Tabs } from '../ui';
import { type Row } from '../data';
import { useResource } from './api';
import { Picker } from './Forms';
import { choices, nextStage, revenueCoverage } from './model';
import { EmployeeFilter, Export, Facts, OptionsFilter, Records, Scope, options } from './Display';

export const reports: Record<string, Record<string, string>> = {
  Business: {
    consolidated: 'Consolidated performance',
    'hospital-summary': 'Hospital summary',
    'medical-summary': 'Medical summary',
  },
  Finance: { revenue: 'Revenue', expenses: 'Expenses', 'profit-loss': 'Profit and loss' },
  Workforce: {
    directory: 'Employee directory',
    leaves: 'Leave requests',
    'attendance/daily': 'Daily attendance',
    'attendance/monthly': 'Monthly attendance',
    'attendance/late': 'Late arrivals',
    'attendance/working-hours': 'Working hours',
    'attendance/overtime': 'Overtime',
  },
  Payroll: {
    'payroll-summary': 'Payroll summary',
    salary: 'Salary',
    'pending-salaries': 'Pending salaries',
    'salary-payments': 'Salary payments',
  },
};
export function Reports() {
  const [category, set] = useState('Business');
  return (
    <Page title="Owner reports" subtitle="Preview records and export the selected report">
      <Tabs items={Object.keys(reports)} value={category} onChange={set} />
      <Catalog key={category} category={category} />
    </Page>
  );
}
function Catalog({ category }: { category: string }) {
  const items = Object.entries(reports[category]).map(([value, label]) => ({ label, value }));
  const [key, select] = useState(items[0].value);
  const payroll = category === 'Payroll';
  return (
    <>
      <Picker label="Report" options={items} value={key} onChange={select} />
      <Scope
        key={key}
        dates={!payroll && key !== 'directory'}
        branch={!payroll && key !== 'expenses'}
        range={key !== 'attendance/daily'}
        type={
          key === 'medical-summary' ? 'MEDICAL' : key === 'hospital-summary' ? 'HOSPITAL' : undefined
        }
      >
        {(scope) =>
          key === 'revenue' &&
          !scope.business &&
          scope.businesses.filter((b) => b.business_type === 'MEDICAL').length > 1 ? (
            <T>
              Select a business for accurate revenue. The server combines medical sales across stores in
              the unfiltered report.
            </T>
          ) : (
            <>
              {['profit-loss', 'consolidated'].includes(key) &&
                revenueCoverage(scope.businesses, scope.business) !== 'full' && (
                  <T muted>
                    Hospital revenue is unavailable. Reports and exports include hospital expenses and
                    exclude hospital revenue.
                  </T>
                )}
              <Filters report={key} params={scope.params} />
            </>
          )
        }
      </Scope>
    </>
  );
}
function Filters({ report, params }: { report: string; params: Row }) {
  const [employee, choose] = useState(''),
    [period, set] = useState(''),
    [status, filter] = useState('');
  const byPeriod = ['salary', 'payroll-summary'].includes(report);
  const byEmployee = byPeriod || ['leaves', 'attendance/monthly', 'salary-payments'].includes(report);
  const periods = useResource<Row[]>('/owner/payroll/periods', undefined, byPeriod);
  const states = byPeriod
    ? [...Object.keys(nextStage), 'FINALIZED', 'REVERSED']
    : report === 'directory'
      ? ['ACTIVE', 'INACTIVE', 'RESIGNED']
      : report === 'salary-payments'
        ? ['COMPLETED', 'REVERSED']
        : report === 'leaves'
          ? ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED']
          : [];
  const filters = {
    ...params,
    employee_id: employee || undefined,
    payroll_period_id: period || undefined,
    status: status || undefined,
  };
  return (
    <>
      {(states.length > 0 || byEmployee) && (
        <Line style={{ alignItems: 'flex-start' }}>
          {byEmployee && <EmployeeFilter value={employee} change={choose} />}
          {byPeriod && (
            <Status query={periods}>
              <OptionsFilter
                value={period}
                label="Period"
                options={options(periods.data, 'period_name')}
                change={set}
              />
            </Status>
          )}
          {states.length > 0 && (
            <OptionsFilter value={status} change={filter} options={choices(states)} label="Status" />
          )}
        </Line>
      )}
      <Preview key={JSON.stringify(filters)} report={report} params={filters} />
    </>
  );
}
function Preview({ report, params }: { report: string; params: Row }) {
  const [run, enable] = useState(false);
  const path = '/owner/reports/' + report;
  const q = useResource<{ report_name: string; columns: string[]; rows: Row[] }>(path, params, run),
    r = q.data;
  return (
    <>
      <Line>
        <Act
          label="Run report"
          icon={FileBarChart}
          busy={q.isFetching}
          onPress={() => (run ? q.refetch() : enable(true))}
        />
      </Line>
      {run && (
        <Status query={q}>
          {r && (
            <>
              <Panel>
                <Line style={{ justifyContent: 'space-between' }}>
                  <T bold>{r.report_name}</T>
                  <Export
                    name={report}
                    path={path}
                    formats={['json', 'csv', 'xlsx', 'pdf']}
                    params={params}
                  />
                </Line>
                <T muted size={12}>
                  {r.rows.length} rows returned · Exports use the same filters.
                </T>
                {r.rows.length > 200 && (
                  <T bold>
                    PDF includes the first 200 rows. Use CSV, XLSX or JSON for all returned rows.
                  </T>
                )}
              </Panel>
              <Records
                rows={r.rows}
                columns={r.columns}
                details={
                  r.columns.length > 5 ? (row) => <Facts row={row} keys={r.columns} /> : undefined
                }
              />
            </>
          )}
        </Status>
      )}
    </>
  );
}
