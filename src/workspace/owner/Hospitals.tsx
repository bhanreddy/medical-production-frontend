import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { useAuthStore } from '@/stores/authStore';
import { Page, Line, Status, T, Tabs, Panel } from '../ui';
import { type Row } from '../data';
import { Stats } from '../Metrics';
import { useResource } from './api';
import { Edit } from './Forms';
import { Facts, Records, Section, Scope, active, options, type ScopeData } from './Display';
import { amount, days, employee, field, multi, numbers, toggle, repeated, select } from './model';
import { address, email, hours, name, phone, zone } from './Organization';
import { Expense } from './Finance';
import { AddEmployee, StaffDetail, useRoleOptions, useStaffSave } from './People';
import { additionalRoles, loginDetails, staffLoginBody, staffLoginFields } from './staffLogin';

const config = [
  name,
  field('hospital_type', 'Hospital type'),
  field('registration_authority', 'Registration authority'),
  field('registration_number', 'Registration number'),
  toggle('visit_pharmacy_enabled','Enable linked hospital prescriptions'),
  numbers('pickup_days','Default pickup days, including the issue date',1,3650),
  field('default_consultation_fee_paise', 'Default consultation fee', 'money'),
  zone,
  phone,
  email,
  address,
  hours,
];
const fee = field('consultation_fee_paise', 'Consultation fee', 'money', true);
const duration = numbers('slot_duration_minutes', 'Slot length (minutes)', 5, 120);

export function Hospitals() {
  const [tab, set] = useState('Overview');
  return (
    <Page title="Hospitals" subtitle="Hospital profiles, staffing and operating expenses">
      <Tabs
        items={['Overview', 'Doctors', 'Reception', 'Approvals', 'Expenses']}
        value={tab}
        onChange={set}
      />
      <Scope
        key={tab}
        required
        branch={tab === 'Approvals' || tab === 'Expenses' || tab === 'Overview'}
        dates={tab === 'Expenses' || tab === 'Overview'}
        type="HOSPITAL"
      >
        {(s) =>
          tab === 'Approvals' ? (
            <Approvals scope={s} />
          ) : tab === 'Expenses' ? (
            <Expenses scope={s} />
          ) : (
            <Hospital scope={s} tab={tab} />
          )
        }
      </Scope>
    </Page>
  );
}
function Hospital({ scope, tab }: { scope: ScopeData; tab: string }) {
  const path = '/owner/hospitals/' + scope.business!.id;
  const q = useResource(path),
    r = q.data;
  const metrics = useResource('/owner/hospitals/metrics', scope.params, tab === 'Overview');
  const stats = metrics.data?.configured_resources;
  return (
    <Status query={q}>
      {r && tab === 'Overview' && (
        <Status query={metrics}>
          {stats && (
            <Stats
              items={[
                ['Doctors', stats.doctors_count],
                ['Receptionists', stats.receptionists_count],
                ['Hospital schedules', stats.active_doctor_schedules],
                ['Expenses', amount(metrics.data?.hospital_expenses_paise)],
              ]}
            />
          )}
          {metrics.data?.operational_modules_active && metrics.data?.operational_metrics ? (
            <>
              <Stats
                items={[
                  ['Visits today', metrics.data.operational_metrics.today_patients ?? 0],
                  ['Active queue', metrics.data.operational_metrics.patient_queue_count ?? 0],
                  ['Completed', metrics.data.operational_metrics.completed_consultations ?? 0],
                  ['Collections', amount(metrics.data.operational_metrics.hospital_collections_paise)],
                ]}
              />
            </>
          ) : (
            <Panel>
              <T bold>Clinical activity unavailable</T>
              <T muted>
                Patient counts, queues, consultations and hospital collections are awaiting the clinical
                modules.
              </T>
            </Panel>
          )}
          <Panel>
            <Line style={{ justifyContent: 'space-between' }}>
              <T bold size={17}>
                {r.name}
              </T>
              <Edit
                label="Edit hospital"
                path={path}
                method="put"
                kind="solid"
                initial={{ ...r, ...r.hospital_profile }}
                fields={config}
              />
            </Line>
            <Facts row={{ ...r, ...r.hospital_profile }} keys={config.slice(1).map((f) => f.key)} />
          </Panel>
        </Status>
      )}
      {r && tab === 'Doctors' && <Doctors hospital={r} path={path} />}
      {r && tab === 'Reception' && (
        <>
          <Line>
            <AddEmployee businesses={[r]} initial={{ business_id: r.id, role: 'RECEPTIONIST' }} />
          </Line>
          <Records
            drawer
            rows={r.receptionists}
            columns={['full_name', 'employee_code', 'branch_name', 'status']}
            details={(e) => <StaffDetail id={e.id} businesses={scope.businesses} />}
          />
        </>
      )}
    </Status>
  );
}
function groupSchedules(schedules: Row[]): Row[] {
  const groups = new Map<string, Row>();
  for (const s of schedules) {
    const key = [
      s.branch_id ?? '',
      s.start_time ?? '',
      s.end_time ?? '',
      s.consultation_fee_paise ?? '',
      s.slot_duration_minutes ?? '',
      s.max_patients ?? '',
    ].join('|');
    const existing = groups.get(key);
    if (existing) {
      if (!existing.days_of_week.includes(s.day_of_week)) {
        existing.days_of_week.push(s.day_of_week);
      }
    } else {
      groups.set(key, {
        branch_id: s.branch_id ?? null,
        days_of_week: [s.day_of_week],
        start_time: s.start_time,
        end_time: s.end_time,
        consultation_fee_paise: s.consultation_fee_paise,
        slot_duration_minutes: s.slot_duration_minutes,
        max_patients: s.max_patients,
      });
    }
  }
  return Array.from(groups.values());
}

function Doctors({ hospital, path }: { hospital: Row; path: string }) {
  const ownerId = useAuthStore((s) => s.user?.id);
  const save = useStaffSave();
  const roles = useRoleOptions();
  const activeBranches = active(hospital.branches);
  const branch = select('branch_id', 'Branch', options(activeBranches));
  function editDoctor(r: Row) {
    const validBranch = activeBranches.some((b) => b.id === r.branch_id) ? r.branch_id : null;
    return (
      <Edit
        label="Edit doctor"
        drawer
        kind="outline"
        path={path + '/doctors/' + r.id}
        method="put"
        initial={{
          branch_id: validBranch,
          registration_number: r.registration_number ?? '',
          registration_authority: r.registration_authority ?? null,
          specialization: r.specialization ?? null,
          phone: r.phone ?? null,
          consultation_fee_paise: r.consultation_fee_paise ?? 0,
          revisit_fee_paise: r.revisit_fee_paise ?? 0,
          slot_duration_minutes: r.slot_duration_minutes ?? 15,
        }}
        fields={[
          { ...branch, nullable: true },
          field('registration_number', 'Registration number', 'text', true),
          field('registration_authority', 'Registration authority', 'text', false, { nullable: true }),
          field('specialization', 'Specialization', 'text', false, { nullable: true }),
          phone,
          fee,
          field('revisit_fee_paise', 'Revisit fee', 'money'),
          duration,
        ]}
        message={() => 'Doctor details updated.'}
      />
    );
  }
  function editSchedule(r: Row, compact = false) {
    const schedules = r.schedules.filter((s: Row) => s.is_active);
    const grouped = groupSchedules(schedules);
    const validBranch = activeBranches.some((b) => b.id === r.branch_id) ? r.branch_id : null;
    return (
      <Edit
        label="Edit schedule"
        drawer
        compact={compact}
        kind={compact ? 'outline' : 'solid'}
        path={path + '/doctors/' + r.id + '/schedule'}
        method="put"
        initial={
          grouped.length
            ? { schedules: grouped }
            : {
                schedules: [
                  {
                    ...(validBranch ? { branch_id: validBranch } : {}),
                    consultation_fee_paise: r.consultation_fee_paise ?? 0,
                    slot_duration_minutes: r.slot_duration_minutes ?? 15,
                  },
                ],
              }
        }
        note={'Replace the weekly schedule for ' + r.name + '. Include every session to keep.'}
        fields={[
          repeated(
            'schedules',
            'Session',
            [
              branch,
              multi('days_of_week', 'Weekdays', days, [], { required: true, allowSelectAll: true }),
              field('start_time', 'Starts', 'time', true),
              field('end_time', 'Ends', 'time', true),
              { ...fee, required: false },
              duration,
              numbers('max_patients', 'Patient limit', 1, 9999),
            ],
            true,
          ),
        ]}
        body={(d) => {
          if (d.schedules.some((s: Row) => s.start_time >= s.end_time))
            throw Error('Each session must end after it starts.');
          const expanded = d.schedules.flatMap((s: Row) => {
            const { days_of_week, ...rest } = s;
            return (days_of_week as string[]).map((day_of_week) => ({ ...rest, day_of_week }));
          });
          return { schedules: expanded };
        }}
      />
    );
  }
  return (
    <>
      <Line>
        <Edit
          label="Add doctor"
          kind="solid"
          icon={Plus}
          path={path + '/doctors'}
          initial={{ consultation_fee_paise: hospital.hospital_profile?.default_consultation_fee_paise }}
          fields={(d) => [
            {
              ...employee,
              required: false,
              clear: [...loginDetails, 'additional_roles'],
              params: { role: 'DOCTOR', status: 'ACTIVE' },
              hint: 'Choose a doctor to assign or enter a new name below.',
            },
            field('full_name', 'Full name', 'text', true, { when: (d) => !d.employee_id, min: 2 }),
            { ...phone, when: (d) => !d.employee_id },
            ...(!d.employee_id
              ? [additionalRoles(roles.HOSPITAL, 'DOCTOR'), ...staffLoginFields(d, true)]
              : []),
            branch,
            field('registration_number', 'Registration number', 'text', true),
            field('registration_authority', 'Registration authority'),
            field('specialization', 'Specialization'),
            fee,
            field('revisit_fee_paise', 'Revisit fee', 'money'),
            duration,
          ]}
          body={(data) => staffLoginBody(data, ownerId)}
          saveWith={save}
          message={(r) =>
            r.login_created
              ? 'Doctor added. Login created. Click Schedule on their row to set weekly consultation hours.'
              : 'Doctor saved. Click Schedule on their row to set weekly consultation hours.'
          }
        />
      </Line>
      <Records
        drawer
        rows={hospital.doctors}
        columns={[
          'name||1.1',
          'specialization||1',
          'branch_name||1.45',
          'consultation_fee_paise||1',
          [
            'Sessions',
            (r) => {
              const count = r.schedules.filter((s: Row) => s.is_active).length;
              return count ? String(count) : '0 (No schedule)';
            },
            0.9,
          ],
        ]}
        action="Schedule"
        actionsWeight={1.85}
        title={(r) => r.name}
        inline={(r) => editSchedule(r, true)}
        details={(r) => {
          const schedules = r.schedules.filter((s: Row) => s.is_active);
          return (
            <>
              <Facts
                row={r}
                keys={[
                  'registration_number',
                  'specialization',
                  'consultation_fee_paise',
                  'revisit_fee_paise',
                  'slot_duration_minutes',
                ]}
              />
              <Line>{editDoctor(r)}</Line>
              {!schedules.length && (
                <T muted>
                  No weekly schedule configured. Receptionists cannot book regular appointment slots until you add sessions below.
                </T>
              )}
              <Records
                rows={schedules}
                columns={['day_of_week', 'start_time', 'end_time', 'consultation_fee_paise', 'max_patients']}
                empty="No scheduled sessions"
              />
              {editSchedule(r)}
            </>
          );
        }}
      />
    </>
  );
}
function Expenses({ scope }: { scope: ScopeData }) {
  const { business_id, ...params } = scope.params;
  const q = useResource<Row[]>('/owner/hospitals/' + business_id + '/expenses', params);
  return (
    <>
      <Line>
        <Expense scope={scope} hospital />
      </Line>
      <Status query={q}>
        <Records
          rows={q.data}
          columns={['expense_date', 'category', 'description', 'payment_mode', 'amount']}
        />
      </Status>
    </>
  );
}

function Approvals({ scope }: { scope: ScopeData }) {
  const branch =
    scope.branch || (scope.business?.branches?.length === 1 ? scope.business.branches[0] : undefined);
  const params = { hospital_id: scope.business?.id, branch_id: branch?.id };
  const refunds = '/hospital/billing/refunds';
  const closings = '/hospital/collections/reconciliation';
  const refundList = useResource<Row[]>(refunds, params, !!branch);
  const closingList = useResource<Row[]>(closings, params, !!branch);
  if (!branch) return <T muted>Choose a branch to review cash closings and refund requests.</T>;
  return (
    <>
      <Section title={'Refund requests · ' + branch.name}>
        <Status query={refundList}>
          <Records
            rows={refundList.data?.filter((r) => r.status === 'PENDING_APPROVAL')}
            empty="No pending refunds"
            columns={['invoice_number', 'requested_amount_paise|Amount', 'refund_method', 'reason']}
            inline={(r) => (
              <Line>
                {['Approve', 'Reject'].map((action) => (
                  <Edit
                    key={action}
                    label={action + ' refund'}
                    danger={action === 'Reject'}
                    path={refunds + '/' + r.id + '/review'}
                    note={
                      action +
                      ' ' +
                      amount(r.requested_amount_paise) +
                      ' for invoice ' +
                      r.invoice_number +
                      '?'
                    }
                    body={() => ({ ...params, action: action.toUpperCase() })}
                  />
                ))}
              </Line>
            )}
          />
        </Status>
      </Section>
      <Section title={'Cash closings · ' + branch.name}>
        <Status query={closingList}>
          <Records
            rows={closingList.data?.filter((r) => r.status === 'SUBMITTED' && r.receptionist_employee_id)}
            empty="No closings awaiting verification"
            columns={[
              'reconciliation_date|Date',
              'receptionist_name',
              'expected_cash_paise|Expected',
              'actual_cash_paise|Actual',
              'discrepancy_paise',
            ]}
            inline={(r) => (
              <Edit
                label="Verify closing"
                path={closings + '/' + r.id + '/verify'}
                note={
                  'Verify ' +
                  amount(r.actual_cash_paise) +
                  ' submitted by ' +
                  r.receptionist_name +
                  ' on ' +
                  r.reconciliation_date +
                  '?'
                }
                body={() => params}
              />
            )}
          />
        </Status>
      </Section>
    </>
  );
}
