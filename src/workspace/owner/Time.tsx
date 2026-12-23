import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { Page, Line, Pager, Status, Tabs } from '../ui';
import { day, formatTime12, type Row } from '../data';
import { Stats } from '../Metrics';
import { useListPage, useResource } from './api';
import { Edit } from './Forms';
import { saveShiftAssignments } from './shiftAssignments';
import {
  EmployeeFilter,
  Facts,
  Records,
  Scope,
  OptionsFilter,
  locationFields,
  Section,
  type ScopeData,
} from './Display';
import { name, zone } from './Organization';
import {
  attendanceStates,
  choices,
  days,
  employee,
  field,
  multi,
  numbers,
  reason,
  select,
  toggle,
} from './model';

const weekly = multi('weekly_offs', 'Weekly days off', days, ['SUNDAY'], { allowSelectAll: true });
const shiftFields = [
  name,
  field('code', 'Shift code', 'text', true),
  zone,
  field('start_time', 'Starts', 'time', true),
  field('end_time', 'Ends', 'time', true),
  toggle('is_overnight', 'Overnight'),
  numbers('break_duration_minutes', 'Break (minutes)', 0, 240),
  numbers('grace_period_minutes', 'Arrival grace (minutes)', 0, 120),
  numbers('early_leave_grace_minutes', 'Departure grace (minutes)', 0, 120),
  multi('working_days', 'Working days', days, days.slice(0, 6), { allowSelectAll: true }),
  weekly,
];
function shiftBody(d: Row) {
  if (d.working_days.some((k: string) => d.weekly_offs.includes(k)))
    throw Error('Remove days off from working days.');
  return { ...d, is_overnight: d.is_overnight || d.end_time <= d.start_time };
}
export function Shifts() {
  const [tab, set] = useState('Shifts');
  return (
    <Page title="Shifts" subtitle="Working hours, weekly days off and staff assignments">
      <Tabs items={['Shifts', 'Assignments']} value={tab} onChange={set} />
      {tab === 'Shifts' ? <Scope>{(s) => <ShiftList {...s} />}</Scope> : <Assignments />}
    </Page>
  );
}
function ShiftList({ businesses, location }: ScopeData) {
  const q = useResource<Row[]>('/owner/shifts', location);
  function edit(row?: Row) {
    return (
      <Edit
        label={row ? 'Edit shift' : 'Create shift'}
        path={'/owner/shifts' + (row ? '/' + row.id : '')}
        method={row ? 'put' : 'post'}
        initial={row || location}
        kind={row ? 'outline' : 'solid'}
        fields={
          row
            ? shiftFields.filter((f) => f.key !== 'code')
            : (d) => [...locationFields(businesses, d), ...shiftFields]
        }
        body={shiftBody}
      />
    );
  }
  function assignShift(r: Row, compact = false) {
    return (
      <Edit
        label="Assign shift"
        drawer
        compact={compact}
        path="/owner/shifts/assignments"
        saveWith={saveShiftAssignments}
        kind="solid"
        initial={{ effective_from: day() }}
        note={r.name + ' · ' + formatTime12(r.start_time) + ' – ' + formatTime12(r.end_time)}
        fields={[
          field('employee_ids', 'Employees', 'employees', true, {
            params: { status: 'ACTIVE', business_id: r.business_id, branch_id: r.branch_id },
          }),
          field('effective_from', 'Effective from', 'date', true),
          field('effective_to', 'Effective through', 'date'),
        ]}
        body={(v) => ({
          ...v,
          shift_id: r.id,
          business_id: r.business_id,
          branch_id: r.branch_id,
        })}
        message={(res) =>
          res?.assigned_count
            ? `${res.assigned_count} employee${res.assigned_count === 1 ? '' : 's'} assigned to ${r.name}.`
            : 'Shift assigned.'
        }
      />
    );
  }
  return (
    <Status query={q}>
      <Line>{edit()}</Line>
      <Records
        drawer
        rows={q.data}
        columns={['name', 'code', 'start_time', 'end_time', 'is_overnight', 'timezone']}
        title={(r) => r.name}
        inline={(r) => assignShift(r, true)}
        details={(r) => (
          <>
            <Facts row={r} keys={shiftFields.map((f) => f.key)} />
            <Line>
              {assignShift(r)}
              {edit(r)}
            </Line>
            <Edit
              label="Delete shift"
              kind="quiet"
              danger
              path={'/owner/shifts/' + r.id}
              method="delete"
              note={'Delete ' + r.name + ' (' + r.code + ')?'}
            />
          </>
        )}
      />
    </Status>
  );
}
function Assignments() {
  const [id, set] = useState('');
  const q = useResource<Row[]>('/owner/shifts/assignments', { employee_id: id || undefined });
  return (
    <>
      <Line>
        <EmployeeFilter value={id} change={set} />
      </Line>
      <Status query={q}>
        <Records
          rows={q.data}
          columns={['employee_name', 'shift_name', 'effective_from', 'effective_to', 'is_active']}
          details={(r) => (
            <Facts
              row={r}
              keys={[
                'employee_code',
                'shift_name',
                'start_time',
                'end_time',
                'working_days',
                'weekly_offs',
                'shift_timezone',
              ]}
            />
          )}
        />
      </Status>
    </>
  );
}

const policy = [
  zone,
  numbers('late_grace_minutes', 'Late grace (min)', 0, 180),
  numbers('early_departure_grace_minutes', 'Early departure grace (min)', 0, 180),
  numbers('half_day_threshold_minutes', 'Half day (min)', 30, 600),
  numbers('full_day_threshold_minutes', 'Full day (min)', 60, 960),
  numbers('overtime_threshold_minutes', 'Overtime threshold (min)', 60, 960),
  toggle('auto_deduct_break', 'Deduct break automatically'),
  toggle('allow_manual_override', 'Allow manual overrides'),
  weekly,
];
const editAttendance = [
  select('status', 'Attendance', attendanceStates, true),
  field('check_in_at', 'Check-in', 'datetime', false, { nullable: true }),
  field('check_out_at', 'Check-out', 'datetime', false, { nullable: true }),
  numbers('break_minutes', 'Break (min)', 0, 480),
  numbers('approved_overtime_minutes', 'Approved overtime (min)', 0, 720),
  numbers('late_minutes', 'Late (min)', 0, 720),
  reason,
  field('notes', 'Notes', 'notes'),
];
export function Attendance() {
  const [tab, set] = useState('Live');
  return (
    <Page title="Attendance" subtitle="Track shifts and review time corrections">
      <Tabs items={['Live', 'Records', 'Corrections', 'Summary', 'Policy']} value={tab} onChange={set} />
      <Scope
        key={tab}
        dates={['Live', 'Records', 'Summary'].includes(tab)}
        range={tab !== 'Live'}
        branch={tab !== 'Corrections'}
      >
        {(s) =>
          tab === 'Live' ? (
            <Live params={s.params} />
          ) : tab === 'Records' ? (
            <TimeRecords scope={s} />
          ) : tab === 'Corrections' ? (
            <Corrections params={s.params} />
          ) : tab === 'Policy' ? (
            <Policy params={s.params} />
          ) : (
            <Summary params={s.params} />
          )
        }
      </Scope>
    </Page>
  );
}
function Policy({ params }: { params: Row }) {
  const q = useResource('/owner/attendance/policy', params);
  return (
    <Status query={q}>
      <Section
        title="Attendance policy"
        action={
          <Edit
            label="Set policy"
            method="put"
            kind="solid"
            path="/owner/attendance/policy"
            fields={policy}
            initial={q.data}
            body={(d) => ({ ...d, ...params })}
            note={
              'Apply to ' +
              (params.branch_id
                ? 'the selected branch'
                : params.business_id
                  ? 'the selected business'
                  : 'the whole organization') +
              '.'
            }
          />
        }
      >
        <Facts row={q.data} keys={policy.map((f) => f.key)} />
      </Section>
    </Status>
  );
}
function Live({ params }: { params: Row }) {
  const [tab, set] = useState('Present');
  const q = useResource('/owner/attendance/live', params, true, 30000),
    counts = q.data?.counts;
  const data = q.data?.[tab.toLowerCase().replace(' ', '_')] || [];
  return (
    <Status query={q}>
      {counts && (
        <>
          <Stats
            items={[
              ['Active staff', counts.total_active_employees],
              ['Checked in', counts.checked_in],
              ['Absent', counts.absent],
              ['Late', counts.late],
            ]}
          />
          <Tabs
            items={['Present', 'Checked in', 'Late', 'Absent', 'On leave']}
            value={tab}
            onChange={set}
          />
          <Records
            rows={data.map((r: Row) =>
              r.employee ? { ...r.employee, ...r.record, status: r.status } : r,
            )}
            columns={['full_name', 'employee_code', 'primary_role', 'status', 'check_in_at']}
          />
        </>
      )}
    </Status>
  );
}
function Summary({ params }: { params: Row }) {
  const q = useResource('/owner/attendance/summary', params);
  return (
    <Status query={q}>
      <Records
        rows={q.data?.employees}
        columns={['full_name', 'present_days', 'absent_days', 'late_count', 'total_worked_minutes']}
        details={(r) => (
          <Facts
            row={r}
            keys={[
              'paid_leave_days',
              'unpaid_leave_days',
              'half_days',
              'weekly_off_days',
              'total_overtime_minutes',
              'approved_overtime_minutes',
            ]}
          />
        )}
      />
    </Status>
  );
}

const requestFields = [
  field('attendance_date', 'Attendance date', 'date', true),
  select('requested_status', 'Correct status', attendanceStates),
  field('requested_check_in_at', 'Correct check-in', 'datetime'),
  field('requested_check_out_at', 'Correct check-out', 'datetime'),
  numbers('requested_break_minutes', 'Break (min)', 0, 480),
  reason,
];
function RequestCorrection({ row }: { row?: Row }) {
  return (
    <Edit
      label="Request correction"
      kind="solid"
      path="/employee/attendance/corrections"
      fields={row ? requestFields.slice(1) : requestFields}
      note={row ? 'Correction for ' + String(row.attendance_date).slice(0, 10) : undefined}
      body={(d) => {
        if (!Object.keys(d).some((k) => k.startsWith('requested_')))
          throw Error('Specify at least one correction.');
        return row
          ? { ...d, attendance_id: row.id, attendance_date: String(row.attendance_date).slice(0, 10) }
          : d;
      }}
    />
  );
}
export function TimeRecords({ scope }: { scope: Partial<ScopeData> }) {
  const [page, turn] = useState(1),
    [id, set] = useState(''),
    [status, filter] = useState('');
  const self = !scope.businesses;
  const query = useListPage(
    self ? '/employee/attendance' : '/owner/attendance',
    { ...scope.params, employee_id: id || undefined, status: status || undefined },
    page,
  );
  return (
    <>
      {self ? (
        <Line>
          <RequestCorrection />
        </Line>
      ) : (
        <Line style={{ alignItems: 'flex-start' }}>
          <EmployeeFilter
            value={id}
            change={(v) => {
              set(v);
              turn(1);
            }}
          />
          <OptionsFilter
            label="Attendance"
            options={choices(attendanceStates)}
            value={status}
            change={(v) => {
              filter(v);
              turn(1);
            }}
          />
          <Edit
            label="Manual entry"
            icon={Plus}
            path="/owner/attendance/manual"
            kind="solid"
            initial={scope.location}
            note="An entry for the same employee and day will be corrected. The original is retained."
            fields={(d) => [
              ...locationFields(scope.businesses!, d),
              employee,
              field('attendance_date', 'Attendance date', 'date', true),
              ...editAttendance,
            ]}
          />
        </Line>
      )}
      <Status query={query}>
        <Records
          rows={query.data?.data}
          columns={[
            ...(self ? [] : ['employee_name']),
            'attendance_date',
            'status',
            'check_in_at',
            'check_out_at',
            'worked_minutes|Minutes',
          ]}
          title={(r) => r.employee_name + ' · ' + String(r.attendance_date).slice(0, 10)}
          details={(r) => (
            <>
              <Facts
                row={r}
                keys={[
                  'status',
                  'check_in_at',
                  'check_out_at',
                  'break_minutes',
                  'worked_minutes',
                  'late_minutes',
                  'overtime_minutes',
                  'approved_overtime_minutes',
                  'notes',
                  'correction_reason',
                  'corrected_at',
                  'original_snapshot',
                ]}
              />
              {self ? (
                <RequestCorrection row={r} />
              ) : (
                <Edit
                  label="Correct attendance"
                  fields={editAttendance}
                  path={'/owner/attendance/' + r.id}
                  method="put"
                  initial={{ ...r, reason: '' }}
                  kind="solid"
                />
              )}
            </>
          )}
        />
        {(query.data?.pagination?.totalPages || 0) > 1 && (
          <Pager page={page} pages={query.data!.pagination!.totalPages} setPage={turn} />
        )}
      </Status>
    </>
  );
}
export function Review({ path, who }: { path: string; who: string }) {
  return (
    <Line>
      {['Approve', 'Reject'].map((action) => (
        <Edit
          key={action}
          label={action}
          submit={action}
          danger={action === 'Reject'}
          kind={action === 'Approve' ? 'solid' : 'outline'}
          path={path + '/' + action.toLowerCase()}
          note={action + ' this request for ' + who + '?'}
          fields={[field('review_notes', 'Review notes', 'notes')]}
        />
      ))}
    </Line>
  );
}
export function Corrections({ params, self = false }: { params?: Row; self?: boolean }) {
  const path = (self ? '/employee' : '/owner') + '/attendance/corrections';
  const q = useResource<Row[]>(path, params);
  return (
    <Status query={q}>
      <Records
        rows={q.data}
        columns={[
          ...(self ? [] : ['employee_name']),
          'attendance_date',
          'requested_status',
          'reason',
          'status',
        ]}
        title={(r) => r.employee_name || 'Correction'}
        details={(r) => (
          <>
            <Facts
              row={r}
              keys={[
                'attendance_date',
                'original_record',
                'requested_check_in_at',
                'requested_check_out_at',
                'requested_break_minutes',
                'requested_status',
                'reason',
                'status',
                'review_notes',
              ]}
            />
            {!self && r.status === 'PENDING' && (
              <Review
                path={path + '/' + r.id}
                who={r.employee_name + ' on ' + String(r.attendance_date).slice(0, 10)}
              />
            )}
          </>
        )}
      />
    </Status>
  );
}
