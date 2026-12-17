import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { Line, T, Page, Status, Tabs } from '../ui';
import { day, type Row } from '../data';
import { useResource } from './api';
import { Edit } from './Forms';
import {
  EmployeeFilter,
  Export,
  Facts,
  Jump,
  Records,
  Scope,
  OptionsFilter,
  locationFields,
  options,
  type ScopeData,
} from './Display';
import { amount, choices, dates, employee, field, human, nextStage, reason } from './model';
import { payFields } from './Salaries';

const base = '/owner/payroll';
export function Payroll() {
  const [tab, set] = useState('Payroll');
  return (
    <Page title="Payroll" subtitle="Generate, review and settle salary records">
      <Tabs items={['Payroll', 'Periods', 'Payments']} value={tab} onChange={set} />
      {tab === 'Periods' ? (
        <Periods />
      ) : (
        <Scope branch={false}>{(s) => <Ledger key={tab} {...s} payments={tab === 'Payments'} />}</Scope>
      )}
    </Page>
  );
}
function Periods() {
  const q = useResource<Row[]>(base + '/periods'),
    businesses = useResource<Row[]>('/owner/businesses');
  return (
    <Status query={businesses}>
      <Status query={q}>
        <Line>
          <Edit
            path={base + '/periods'}
            label="Create period"
            kind="solid"
            icon={Plus}
            fields={(d) => [
              ...locationFields(businesses.data || [], d),
              field('period_code', 'Period code', 'text', true, { min: 2 }),
              field('period_name', 'Period name', 'text', true, { min: 2 }),
              ...dates,
            ]}
          />
        </Line>
        <Records
          rows={q.data}
          columns={[
            'period_name',
            'period_code',
            'start_date',
            'end_date',
            ['Business', (r) => businesses.data?.find((b) => b.id === r.business_id)?.name || 'All'],
          ]}
          inline={(r) => <Generate period={r} businesses={businesses.data || []} />}
        />
      </Status>
    </Status>
  );
}
function Generate({ period, businesses }: { period: Row; businesses: Row[] }) {
  const b = businesses.find((v) => v.id === period.business_id);
  const branch = b?.branches?.find((v: Row) => v.id === period.branch_id);
  const scope = {
    business_id: period.business_id || undefined,
    branch_id: period.branch_id || undefined,
  };
  return (
    <Edit
      label="Generate"
      submit="Generate"
      compact
      kind="solid"
      path={base + '/generate'}
      note={
        [period.period_name, b?.name || 'All businesses', branch?.name || 'All branches'].join(' · ') +
        '. Include all eligible staff or select one employee.'
      }
      fields={[
        {
          ...employee,
          required: false,
          params: { ...scope, status: 'ACTIVE' },
          hint: 'Leave empty for all eligible staff.',
        },
        field('bonus', 'Bonus override', 'money', false, { when: (d) => !!d.employee_id }),
        field('incentive', 'Incentive override', 'money', false, { when: (d) => !!d.employee_id }),
      ]}
      body={(d) => ({
        payroll_period_id: period.id,
        ...scope,
        employee_id: d.employee_id,
        bonus_overrides: d.bonus != null ? { [d.employee_id]: d.bonus } : undefined,
        incentive_overrides: d.incentive != null ? { [d.employee_id]: d.incentive } : undefined,
      })}
      message={(r) =>
        r.length
          ? r.length + ' payroll records generated.'
          : 'No new records. Check existing payroll and salary structures.'
      }
    />
  );
}
function Ledger({ payments, params, businesses }: ScopeData & { payments: boolean }) {
  const [period, set] = useState(''),
    [id, choose] = useState(''),
    [status, filter] = useState(''),
    [paid, pay] = useState('');
  const periods = useResource<Row[]>(base + '/periods', undefined, !payments);
  const selected = periods.data?.find((r) => r.id === period);
  const q = useResource<Row[]>(payments ? base + '/payments' : base, {
    ...params,
    employee_id: id || undefined,
    status: status || undefined,
    payroll_period_id: (!payments && period) || undefined,
    payment_status: (!payments && paid) || undefined,
  });
  return (
    <>
      <Line style={{ alignItems: 'flex-start' }}>
        {!payments && (
          <OptionsFilter
            label="Period"
            value={period}
            options={options(periods.data, 'period_name')}
            change={set}
          />
        )}
        <EmployeeFilter value={id} change={choose} />
        <OptionsFilter
          label="Status"
          value={status}
          options={choices(
            payments ? ['COMPLETED', 'REVERSED'] : [...Object.keys(nextStage), 'FINALIZED', 'REVERSED'],
          )}
          change={filter}
        />
        {!payments && (
          <OptionsFilter
            label="Payment"
            value={paid}
            options={choices(['UNPAID', 'PARTIALLY_PAID', 'PAID'])}
            change={pay}
          />
        )}
      </Line>
      {!payments && (
        <Status query={periods}>
          {selected && !id && (!params.business_id || params.business_id === selected.business_id) ? (
            <Line>
              <T bold>{selected.period_name}</T>
              <Generate period={selected} businesses={businesses} />
            </Line>
          ) : (
            <T muted size={13}>
              Open Periods to create a pay period and generate payroll.
            </T>
          )}
        </Status>
      )}
      <Status query={q}>
        {payments ? (
          <Payments rows={q.data} />
        ) : (
          <Records
            rows={q.data}
            columns={[
              'employee_name',
              'period_name',
              'net_payable_paise',
              'pending_amount_paise|Pending',
              'status',
              'payment_status',
            ]}
            title={(r) => r.employee_name + ' · ' + r.period_code}
            details={(r) => <PayrollRecord id={r.id} />}
          />
        )}
      </Status>
      <Jump path="/owner/payslips" label="Payslips" detail="Review and download finalized statements" />
    </>
  );
}

export function Payments({ rows, self = false }: { rows?: Row[]; self?: boolean }) {
  return (
    <Records
      rows={rows}
      columns={[
        ...(self ? [] : ['employee_name']),
        'payment_date',
        'amount_paise',
        'payment_mode',
        'payment_reference',
        'status',
      ]}
      details={(r) => (
        <>
          <Facts
            row={r}
            keys={[
              'payment_date',
              'amount_paise',
              'payment_mode',
              'payment_reference',
              'notes',
              'reversal_reason',
            ]}
          />
          {!self && r.status === 'COMPLETED' && (
            <Edit
              path={base + '/payments/' + r.id + '/reverse'}
              danger
              label="Reverse payment"
              submit="Reverse"
              fields={[reason]}
              note={
                'Reverse ' +
                amount(r.amount_paise) +
                ' for ' +
                r.employee_name +
                '? The amount will become payable again.'
              }
            />
          )}
        </>
      )}
    />
  );
}
export function PayrollFacts({ row }: { row: Row }) {
  return (
    <Facts
      row={row}
      keys={[
        'period_name',
        'status',
        'salary_basis',
        'attendance_summary',
        'basic_earned_paise',
        'allowances_paise',
        'overtime_paise',
        'bonus_paise',
        'incentive_paise',
        'gross_earnings_paise',
        'total_deductions_paise',
        'net_payable_paise',
        'payment_status',
        'paid_amount_paise',
        'pending_amount_paise',
      ]}
    />
  );
}
function PayrollRecord({ id }: { id: string }) {
  const path = base + '/' + id;
  const q = useResource(path),
    r = q.data;
  const next = r && nextStage[r.status],
    final = r?.status === 'FINALIZED';
  const label = r?.employee_name + ' · ' + r?.period_name + ' · ' + amount(r?.net_payable_paise);
  return (
    <Status query={q}>
      {r && (
        <>
          <Line>
            {next && (
              <Edit
                label={human(next)}
                kind="solid"
                path={path + '/' + next}
                fields={[field('notes', 'Notes', 'notes')]}
                submit={human(next)}
                note={
                  label +
                  (next === 'finalize'
                    ? ' · Finalizing locks this record and posts the salary expense.'
                    : '')
                }
              />
            )}
            {final && r.pending_amount_paise > 0 && (
              <Edit
                path={base + '/payments'}
                label="Record payment"
                kind="solid"
                submit="Record payment"
                note={
                  r.employee_name +
                  ' · ' +
                  r.period_name +
                  ' · ' +
                  amount(r.pending_amount_paise) +
                  ' outstanding. Enter a full or partial payment.'
                }
                initial={{ amount_paise: r.pending_amount_paise, payment_date: day() }}
                fields={[...payFields, field('payment_date', 'Payment date', 'date', true)]}
                body={(d) => {
                  if (d.amount_paise > r.pending_amount_paise)
                    throw Error('Payment exceeds the outstanding amount.');
                  return { ...d, payroll_record_id: id };
                }}
              />
            )}
            {final && (
              <Edit
                label="Generate payslip"
                path={'/owner/payslips/generate/' + id}
                note={label}
                message={() => 'Statement available in Payslips.'}
              />
            )}
          </Line>
          <PayrollFacts row={r} />
          <T bold>Components</T>
          <Records rows={r.components} columns={['name', 'component_type', 'amount_paise']} />
          {!!r.payments?.length && (
            <>
              <T bold>Payments</T>
              <Payments rows={r.payments.map((p: Row) => ({ ...p, employee_name: r.employee_name }))} />
            </>
          )}
          {final && (
            <Edit
              path={path + '/adjust'}
              label="Create adjustment"
              note={label + ' · A separate adjustment will be created.'}
              fields={[
                field('component_name', 'Component'),
                field('adjustment_amount_paise', 'Signed adjustment', 'adjustment', true),
                reason,
              ]}
            />
          )}
          {r.status !== 'REVERSED' &&
            (r.paid_amount_paise > 0 ? (
              <T muted>Reverse payments before reversing this payroll.</T>
            ) : (
              <Edit
                label="Reverse payroll"
                submit="Reverse"
                danger
                kind="quiet"
                path={path + '/reverse'}
                note={'Reverse payroll for ' + label + '?'}
                fields={[reason]}
              />
            ))}
        </>
      )}
    </Status>
  );
}

export function Payslips({ self = false }: { self?: boolean }) {
  const [employeeId, choose] = useState(''),
    [period, set] = useState('');
  const path = (self ? '/employee' : '/owner') + '/payslips';
  const periods = useResource<Row[]>(base + '/periods', undefined, !self);
  const q = useResource<Row[]>(
    path,
    self ? undefined : { employee_id: employeeId || undefined, payroll_period_id: period || undefined },
  );
  return (
    <Page title={self ? 'My payslips' : 'Payslips'} subtitle="Finalized statements and PDF downloads">
      {!self && (
        <Status query={periods}>
          <Line style={{ alignItems: 'flex-start' }}>
            <EmployeeFilter value={employeeId} change={choose} />
            <OptionsFilter
              label="Period"
              value={period}
              options={options(periods.data, 'period_name')}
              change={set}
            />
          </Line>
        </Status>
      )}
      <Status query={q}>
        <Records
          rows={q.data}
          columns={[
            'payslip_number',
            ...(self ? [] : ['employee_name']),
            ['Period', (r) => r.snapshot?.period?.name],
            'net_payable_paise',
            'payment_status',
          ]}
          title={(r) => r.payslip_number}
          details={(r) => <Slip path={path + '/' + r.id} />}
          inline={(r) => <Export name={r.payslip_number} path={path + '/' + r.id + '/pdf'} />}
        />
      </Status>
    </Page>
  );
}
function Slip({ path }: { path: string }) {
  const q = useResource(path),
    s = q.data?.snapshot;
  return (
    <Status query={q}>
      {s && (
        <>
          <T bold>
            {s.employee.full_name} · {s.employee.employee_code}
          </T>
          <T>
            {s.organization_name} · {s.period.name}
          </T>
          <Facts row={s.totals} />
          <Records
            rows={[...s.earnings, ...s.deductions]}
            columns={['name', 'component_type', 'amount_paise']}
          />
          <Facts row={s.payment_summary} />
          <Export name={s.payslip_number} path={path + '/pdf'} />
        </>
      )}
    </Status>
  );
}
