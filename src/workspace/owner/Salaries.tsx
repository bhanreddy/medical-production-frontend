import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { Line, Page, Status, Tabs } from '../ui';
import { type Row, day } from '../data';
import { useResource } from './api';
import { Edit } from './Forms';
import { EmployeeFilter, Facts, Records } from './Display';
import { employee, field, group, modes, numbers, positive, repeated, select, toggle } from './model';

export const payFields = [
  positive('amount_paise', 'Amount'),
  select('payment_mode', 'Payment method', modes, true),
  field('payment_reference', 'Reference'),
  field('notes', 'Notes', 'notes'),
];
const component = [
  field('name', 'Name', 'text', true),
  field('code', 'Code', 'text', true),
  field('amount_paise', 'Amount', 'money', true),
];
const fields = [
  select('salary_basis', 'Pay basis', ['MONTHLY', 'DAILY', 'HOURLY'], true),
  field('basic_amount_paise', 'Basic pay', 'money', true),
  field('effective_from', 'Effective from', 'date', true),
  numbers('working_days_per_month', 'Working days per month', 1, 31),
  field('standard_daily_hours', 'Hours per day', 'decimal', false, { min: 0.01, max: 24 }),
  field('overtime_rate_paise', 'Overtime per hour', 'money'),
  field('bonus_default_paise', 'Default bonus', 'money'),
  field('incentive_default_paise', 'Default incentive', 'money'),
  repeated('allowances', 'Allowance', [...component, toggle('pro_rata', 'Prorate with days worked')]),
  repeated('fixed_deductions', 'Fixed deduction', component),
  group('deduction_policy', 'Deductions', [
    toggle('deduct_unpaid_leave', 'Deduct unpaid leave', true),
    toggle('deduct_absent_days', 'Deduct absences', true),
    toggle('deduct_half_day', 'Deduct half days', true),
    toggle('auto_recover_advances', 'Recover advances', true),
    numbers('max_advance_recovery_pct', 'Recovery limit (%)', 1, 100),
    select(
      'late_deduction_mode',
      'Late deduction',
      ['NONE', 'PER_OCCURRENCE', 'THRESHOLD_HALF_DAY'],
      true,
      { defaultValue: 'NONE' },
    ),
    numbers('late_grace_count', 'Late arrival grace count', 0, 365),
    field('late_penalty_paise', 'Late penalty', 'money'),
  ]),
  field('reason', 'Reason', 'notes'),
];
export function Structure({ row, self = false }: { row: Row; self?: boolean }) {
  return (
    <>
      <Facts
        row={row}
        keys={[
          'salary_basis',
          'basic_amount_paise',
          'effective_from',
          'effective_to',
          'working_days_per_month',
          'standard_daily_hours',
          'overtime_rate_paise',
          'bonus_default_paise',
          'incentive_default_paise',
          'allowances',
          'fixed_deductions',
          'deduction_policy',
        ]}
      />
      {!self && row.is_current && (
        <Edit
          label="Revise salary"
          path="/owner/salary-structures"
          kind="solid"
          initial={{ ...row, effective_from: day(), reason: '' }}
          fields={fields}
          note={
            'Create a new salary version for ' +
            row.employee_name +
            '. Finalized payroll stays unchanged.'
          }
          body={(v) => ({ ...v, employee_id: row.employee_id, business_id: row.business_id })}
        />
      )}
    </>
  );
}
export function Salaries() {
  const [id, set] = useState(''),
    [tab, choose] = useState('Current');
  const base = '/owner/salary-structures';
  const path = base + (tab === 'Advances' ? '/advances' : tab === 'Revisions' ? '/revisions' : '');
  const q = useResource<Row[]>(path, {
    employee_id: id || undefined,
    current_only: tab === 'Current' ? true : undefined,
  });
  return (
    <Page
      title="Salary structures"
      subtitle="Pay rates, effective dates and advances"
      actions={
        tab === 'Advances' ? (
          <Edit
            path={path}
            fields={[
              employee,
              field('advance_date', 'Advance date', 'date', true),
              ...payFields,
              field('installment_paise', 'Recovery per period', 'money'),
            ]}
            initial={{ advance_date: day() }}
            label="Record advance"
            icon={Plus}
            kind="solid"
          />
        ) : (
          <Edit
            label="Set salary"
            kind="solid"
            path={base}
            icon={Plus}
            initial={{ effective_from: day(), salary_basis: 'MONTHLY' }}
            fields={[employee, ...fields]}
            note="Saving creates a salary version. Enter statutory deductions manually if applicable."
          />
        )
      }
    >
      <Tabs items={['Current', 'All versions', 'Revisions', 'Advances']} value={tab} onChange={choose} />
      <Line>
        <EmployeeFilter value={id} change={set} />
      </Line>
      <Status query={q}>
        {tab === 'Advances' ? (
          <Records
            rows={q.data}
            columns={[
              'employee_name',
              'advance_date',
              'amount_paise',
              'recovered_paise',
              'remaining_paise',
              'status',
            ]}
            details={(r) => (
              <Facts
                row={r}
                keys={['installment_paise', 'payment_mode', 'payment_reference', 'notes']}
              />
            )}
          />
        ) : tab === 'Revisions' ? (
          <Records
            rows={q.data}
            columns={['employee_name', 'employee_code', 'effective_from', 'reason', 'created_at']}
          />
        ) : (
          <Records
            rows={q.data}
            columns={[
              'employee_name',
              'salary_basis',
              'basic_amount_paise',
              'effective_from',
              'version',
              'is_current',
            ]}
            title={(r) => r.employee_name + ' · ' + r.employee_code}
            details={(r) => <Structure row={r} />}
          />
        )}
      </Status>
    </Page>
  );
}
