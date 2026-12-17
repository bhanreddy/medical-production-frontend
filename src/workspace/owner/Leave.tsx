import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { Page, Line, Status, Tabs, Field, Empty, T } from '../ui';
import { day, type Row } from '../data';
import { Edit } from './Forms';
import { useResource } from './api';
import { choices, dates, field, reason, select, toggle } from './model';
import {
  EmployeeFilter,
  Facts,
  Records,
  Scope,
  OptionsFilter,
  locationFields,
  options,
  type ScopeData,
} from './Display';
import { name } from './Organization';
import { Review } from './Time';

export function Leave() {
  const [tab, set] = useState('Requests'),
    [range, limit] = useState('All dates');
  return (
    <Page title="Leave & holidays" subtitle="Requests, entitlements and the holiday calendar">
      <Tabs items={['Requests', 'Balances', 'Leave types', 'Holidays']} value={tab} onChange={set} />
      {tab === 'Requests' && <Tabs items={['All dates', 'Date range']} value={range} onChange={limit} />}
      {tab === 'Balances' ? (
        <Balances />
      ) : (
        <Scope
          key={tab}
          dates={tab === 'Requests' && range === 'Date range'}
          branch={tab === 'Requests'}
        >
          {(s) =>
            tab === 'Requests' ? (
              <Requests params={s.params} />
            ) : tab === 'Leave types' ? (
              <Types {...s} />
            ) : (
              <Holidays {...s} />
            )
          }
        </Scope>
      )}
    </Page>
  );
}
function Types({ location, businesses }: ScopeData) {
  const q = useResource<Row[]>('/owner/leaves/types', location);
  return (
    <>
      <Line>
        <Edit
          label="New leave type"
          kind="solid"
          icon={Plus}
          path="/owner/leaves/types"
          initial={location}
          fields={[
            locationFields(businesses, location)[0],
            name,
            field('code', 'Code', 'text', true, { min: 2 }),
            select(
              'category',
              'Category',
              ['PAID', 'UNPAID', 'SICK', 'CASUAL', 'EARNED', 'COMP_OFF', 'OTHER'],
              true,
            ),
            field('annual_entitlement_days', 'Days per year', 'decimal', true, { max: 365 }),
            toggle('is_paid', 'Paid leave'),
            toggle('allow_half_day', 'Allow half days', true),
          ]}
        />
      </Line>
      <Status query={q}>
        <Records
          rows={q.data}
          columns={['name', 'code', 'category', 'is_paid', 'annual_entitlement_days', 'allow_half_day']}
        />
      </Status>
    </>
  );
}
function Holidays({ location, businesses }: ScopeData) {
  const [year, set] = useState(day().slice(0, 4));
  const valid = /^\d{4}$/.test(year);
  const q = useResource<Row[]>('/owner/holidays', { ...location, year }, valid);
  return (
    <>
      <Line>
        <Field label="Year" number value={year} onChange={set} maxLength={4} />
        <Edit
          label="Add holiday"
          path="/owner/holidays"
          kind="solid"
          icon={Plus}
          initial={location}
          fields={(d) => [
            ...locationFields(businesses, d),
            name,
            field('holiday_date', 'Date', 'date', true),
            select(
              'holiday_type',
              'Holiday type',
              ['PUBLIC', 'OPTIONAL', 'COMPANY', 'WEEKLY_SPECIAL'],
              true,
            ),
            toggle('is_paid', 'Paid holiday', true),
            field('description', 'Description', 'notes'),
          ]}
        />
      </Line>
      {valid ? (
        <Status query={q}>
          <Records
            rows={q.data}
            columns={['name', 'holiday_date', 'holiday_type', 'is_paid', 'description']}
            inline={(r) => (
              <Edit
                compact
                danger
                label="Remove"
                path={'/owner/holidays/' + r.id}
                method="delete"
                note={'Remove ' + r.name + ' on ' + String(r.holiday_date).slice(0, 10) + '?'}
              />
            )}
          />
        </Status>
      ) : (
        <T>Enter a four-digit year.</T>
      )}
    </>
  );
}
export function Balances({ self = false }: { self?: boolean }) {
  const [employee, set] = useState(''),
    [year, change] = useState(day().slice(0, 4));
  const valid = /^\d{4}$/.test(year);
  const q = useResource<Row[]>(
    self ? '/employee/leaves/balances' : '/owner/leaves/balances',
    { employee_id: employee || undefined, year },
    valid && (self || !!employee),
  );
  return (
    <>
      <Line style={{ alignItems: 'flex-start' }}>
        {!self && <EmployeeFilter value={employee} change={set} />}
        <Field label="Year" number value={year} onChange={change} maxLength={4} />
      </Line>
      {!valid ? (
        <T>Enter a four-digit year.</T>
      ) : !self && !employee ? (
        <Empty text="Select an employee to view leave balances" />
      ) : (
        <Status query={q}>
          <Records
            rows={q.data}
            columns={[
              'leave_type_name|Leave type',
              'entitled_days',
              'carried_forward_days',
              'used_days',
              'pending_days',
              'remaining_days',
            ]}
          />
        </Status>
      )}
    </>
  );
}
export function RequestLeave() {
  const balances = useResource<Row[]>('/employee/leaves/balances');
  return (
    <Status query={balances}>
      {balances.data?.length ? (
        <Edit
          label="Request leave"
          kind="solid"
          path="/employee/leaves"
          icon={Plus}
          submit="Submit request"
          fields={[
            select(
              'leave_type_id',
              'Leave type',
              options(balances.data, 'leave_type_name', 'leave_type_id'),
              true,
            ),
            ...dates,
            toggle('is_partial_day', 'Partial day'),
            select('partial_day_portion', 'Portion', ['FIRST_HALF', 'SECOND_HALF', 'HOURS'], true, {
              when: (d) => d.is_partial_day,
            }),
            field('partial_hours', 'Hours', 'decimal', true, {
              when: (d) => d.is_partial_day && d.partial_day_portion === 'HOURS',
              min: 0.01,
              max: 8,
            }),
            reason,
          ]}
          body={(d) => {
            if (d.is_partial_day && d.start_date !== d.end_date)
              throw Error('Choose the same start and end date for a partial day.');
            return d;
          }}
        />
      ) : (
        <T muted>No leave types available. Contact your manager.</T>
      )}
    </Status>
  );
}
export function Requests({ params, self = false }: { params?: Row; self?: boolean }) {
  const [status, set] = useState(''),
    [id, choose] = useState('');
  const path = self ? '/employee/leaves' : '/owner/leaves';
  const q = useResource<Row[]>(path, {
    ...params,
    status: status || undefined,
    employee_id: id || undefined,
  });
  return (
    <>
      <Line style={{ alignItems: 'flex-start' }}>
        {!self && <EmployeeFilter value={id} change={choose} />}
        <OptionsFilter
          label="Status"
          value={status}
          change={set}
          options={choices(['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'])}
        />
      </Line>
      <Status query={q}>
        <Records
          rows={q.data}
          columns={[
            ...(self ? [] : ['employee_name']),
            'leave_type_name|Leave type',
            'start_date',
            'end_date',
            'total_days',
            'status',
          ]}
          title={(r) => r.employee_name || 'Leave request'}
          details={(r) => (
            <>
              <Facts
                row={r}
                keys={[
                  'leave_type_name',
                  'start_date',
                  'end_date',
                  'total_days',
                  'is_paid',
                  'partial_day_portion',
                  'partial_hours',
                  'reason',
                  'status',
                  'review_notes',
                ]}
              />
              {!self && r.status === 'PENDING' && (
                <Review
                  path={path + '/' + r.id}
                  who={r.employee_name + ' · ' + r.leave_type_name + ' · ' + r.total_days + ' days'}
                />
              )}
            </>
          )}
        />
      </Status>
    </>
  );
}
