import React, { useState } from 'react';
import { Clock3, LogOut } from 'lucide-react-native';
import {
  Page,
  Panel,
  Col,
  Status,
  T,
  Tabs,
  Line,
  Field,
  Problem,
  Empty,
  Reveal,
  grow,
  useSpace,
} from '../ui';
import { day, isDay, type Row } from '../data';
import { Edit } from './Forms';
import { Facts, Jump, Records, Section, Split, State, display } from './Display';
import { useResource } from './api';
import { field, select } from './model';
import { Corrections, TimeRecords } from './Time';
import { Balances, RequestLeave, Requests } from './Leave';
import { Structure } from './Salaries';
import { Payments, PayrollFacts, Payslips } from './Payroll';

import { useWork } from '../work/context';
import { permits } from '../work/policy';

export function MyDay() {
  const { active } = useWork();
  const attendance = permits(active, '/employee/attendance');
  const profile = useResource('/employee/profile');
  const { c } = useSpace();
  const p = profile.data,
    e = p?.employee;
  return (
    <Page
      title="My day"
      subtitle={[p?.assigned_business?.name, p?.assigned_branch?.name].filter(Boolean).join(' · ')}
    >
      <Status query={profile}>
        {e && (
          <Reveal>
            <Col>
              <Panel style={{ backgroundColor: c.primaryLight, borderColor: c.primaryLight }}>
                <Line>
                  <Col style={grow}>
                    <T bold size={20}>
                      {e.full_name}
                    </T>
                    <T>
                      {e.employee_code} · {e.primary_role}
                    </T>
                  </Col>
                  <State value={e.status} />
                </Line>
                {attendance && <Clock employee={e} />}
              </Panel>
              <Split>
                <MyShift />
                <Section title="Quick links">
                  {attendance && (
                    <Jump
                      label="My attendance"
                      path="/employee/attendance"
                      detail="Time records and correction requests"
                    />
                  )}
                  {permits(active, '/employee/leaves') && (
                    <Jump
                      label="My leave"
                      path="/employee/leaves"
                      detail="Request time off and check balances"
                    />
                  )}
                  {permits(active, '/employee/salary') && (
                    <Jump label="My salary" path="/employee/salary" detail="Salary structure and payments" />
                  )}
                  {permits(active, '/employee/payslips') && (
                    <Jump label="My payslips" path="/employee/payslips" detail="Download PDF statements" />
                  )}
                </Section>
              </Split>
              <Section title="My profile">
                <Facts
                  row={e}
                  keys={['email', 'phone', 'address', 'joining_date', 'employment_type', 'emergency_contact']}
                />
                <Records
                  rows={e.assignments}
                  columns={['business_name', 'branch_name', 'role', 'is_active']}
                />
              </Section>
            </Col>
          </Reveal>
        )}
      </Status>
    </Page>
  );
}
function Clock({ employee }: { employee: Row }) {
  const q = useResource('/employee/attendance/status', undefined, true, 30000),
    r = q.data;
  const working = r?.checked_in;
  const assignments = (employee.assignments || []).filter((a: Row) => a.is_active);
  const label = working ? 'Check out' : 'Check in';
  const start = r?.active_session?.check_in_at;
  const end = r?.today_record?.check_out_at;
  return (
    <Status query={q}>
      {r && (
        <Line>
          <T style={grow}>
            {working
              ? 'Checked in · ' + display('check_in_at', start)
              : end
                ? 'Checked out · ' + display('check_out_at', end)
                : 'No active shift'}
          </T>
          <Edit
            label={label}
            kind="solid"
            icon={working ? LogOut : Clock3}
            submit={label}
            path={'/employee/attendance/' + (working ? 'check-out' : 'check-in')}
            note={'The server records your ' + label.toLowerCase() + ' time.'}
            fields={[
              ...(!working && assignments.length > 1
                ? [
                    select(
                      'assignment',
                      'Location',
                      assignments.map((a: Row) => ({
                        value: a.id,
                        label: [a.business_name, a.branch_name].filter(Boolean).join(' · '),
                      })),
                      true,
                    ),
                  ]
                : []),
              field('notes', 'Notes', 'notes'),
            ]}
            body={(d) => {
              const a = assignments.find((a: Row) => a.id === d.assignment);
              return {
                notes: d.notes,
                ...(a ? { business_id: a.business_id, branch_id: a.branch_id } : {}),
              };
            }}
            message={() => (working ? 'Checked out.' : 'Checked in.')}
          />
        </Line>
      )}
    </Status>
  );
}
function MyShift() {
  const q = useResource('/employee/shift');
  return (
    <Section title="My shift">
      <Status query={q}>
        {q.data ? (
          <Facts
            row={q.data}
            keys={[
              'name',
              'start_time',
              'end_time',
              'timezone',
              'is_overnight',
              'break_duration_minutes',
              'grace_period_minutes',
              'weekly_offs',
            ]}
          />
        ) : (
          <Empty text="No shift assigned for today" />
        )}
      </Status>
    </Section>
  );
}
export function MyAttendance() {
  const [tab, set] = useState('Records'),
    [from, start] = useState(day().slice(0, 7) + '-01'),
    [to, end] = useState(day());
  return (
    <Page title="My attendance" subtitle="Time history and correction requests">
      <Tabs items={['Records', 'Corrections']} value={tab} onChange={set} />
      {tab === 'Records' ? (
        <>
          <Line>
            <Field
              label="From"
              placeholder="YYYY-MM-DD"
              value={from}
              onChange={start}
              style={{ flexGrow: 1, flexBasis: 160 }}
            />
            <Field
              label="Through"
              placeholder="YYYY-MM-DD"
              value={to}
              onChange={end}
              style={{ flexGrow: 1, flexBasis: 160 }}
            />
          </Line>
          {isDay(from) && isDay(to) && from <= to ? (
            <TimeRecords key={from + to} scope={{ params: { from_date: from, to_date: to } }} />
          ) : (
            <Problem error="Choose a valid date range." />
          )}
        </>
      ) : (
        <Corrections self />
      )}
    </Page>
  );
}
export function MyLeave() {
  const [tab, set] = useState('Requests');
  return (
    <Page title="My leave" actions={<RequestLeave />}>
      <Tabs items={['Requests', 'Balances']} value={tab} onChange={set} />
      {tab === 'Requests' ? <Requests self /> : <Balances self />}
    </Page>
  );
}
export function MySalary() {
  const { active } = useWork();
  const q = useResource('/employee/salary'),
    r = q.data;
  const [tab, set] = useState('Current');
  return (
    <Page title="My salary" subtitle="Your salary history and payments">
      <Tabs items={['Current', 'History', 'Payroll', 'Payments']} value={tab} onChange={set} />
      <Status query={q}>
        {r &&
          (tab === 'Current' ? (
            r.current_structure ? (
              <Structure row={r.current_structure} self />
            ) : (
              <Empty text="No salary structure assigned" />
            )
          ) : tab === 'History' ? (
            <Records
              rows={r.salary_history}
              columns={['effective_from', 'salary_basis', 'basic_amount_paise', 'is_current']}
              details={(s) => <Structure row={s} self />}
            />
          ) : tab === 'Payroll' ? (
            <Records
              rows={r.payroll_records}
              columns={['period_name', 'net_payable_paise', 'pending_amount_paise', 'payment_status']}
              details={(s) => <PayrollFacts row={s} />}
            />
          ) : (
            <Payments rows={r.payments} self />
          ))}
      </Status>
      {permits(active, '/employee/payslips') && (
        <Jump label="Download my payslips" path="/employee/payslips" />
      )}
    </Page>
  );
}
export function MyPayslips() {
  return <Payslips self />;
}
