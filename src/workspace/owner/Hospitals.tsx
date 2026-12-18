import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { Page, Line, Status, T, Tabs, Panel } from '../ui';
import { type Row } from '../data';
import { Stats } from '../Metrics';
import { useResource } from './api';
import { Edit } from './Forms';
import { Facts, Jump, Records, Scope, active, options, type ScopeData } from './Display';
import { amount, days, employee, field, numbers, repeated, select } from './model';
import { address, email, hours, name, phone, zone } from './Organization';
import { Expense } from './Finance';
import { AddEmployee, StaffDetail } from './People';

const config = [
  name,
  field('hospital_type', 'Hospital type'),
  field('registration_authority', 'Registration authority'),
  field('registration_number', 'Registration number'),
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
      <Tabs items={['Overview', 'Doctors', 'Reception', 'Expenses']} value={tab} onChange={set} />
      <Scope
        key={tab}
        required
        branch={tab === 'Expenses' || tab === 'Overview'}
        dates={tab === 'Expenses' || tab === 'Overview'}
        type="HOSPITAL"
      >
        {(s) => (tab === 'Expenses' ? <Expenses scope={s} /> : <Hospital scope={s} tab={tab} />)}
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
              <Jump
                path="/hospital"
                label="Open Hospital Reception workspace"
                detail="Patients, appointments, live queues, revisits, billing, and collections"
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
            rows={r.receptionists}
            columns={['full_name', 'employee_code', 'branch_name', 'status']}
            details={(e) => <StaffDetail id={e.id} businesses={scope.businesses} />}
          />
        </>
      )}
    </Status>
  );
}
function Doctors({ hospital, path }: { hospital: Row; path: string }) {
  const branch = select('branch_id', 'Branch', options(active(hospital.branches)));
  return (
    <>
      <Line>
        <Edit
          label="Add doctor"
          kind="solid"
          icon={Plus}
          path={path + '/doctors'}
          initial={{ consultation_fee_paise: hospital.hospital_profile?.default_consultation_fee_paise }}
          fields={[
            {
              ...employee,
              required: false,
              params: { role: 'DOCTOR', status: 'ACTIVE' },
              hint: 'Choose a doctor to assign or enter a new name below.',
            },
            field('full_name', 'Full name', 'text', true, { when: (d) => !d.employee_id, min: 2 }),
            { ...email, when: (d) => !d.employee_id },
            { ...phone, when: (d) => !d.employee_id },
            branch,
            field('registration_number', 'Registration number', 'text', true),
            field('registration_authority', 'Registration authority'),
            field('specialization', 'Specialization'),
            fee,
            field('revisit_fee_paise', 'Revisit fee', 'money'),
            duration,
          ]}
        />
      </Line>
      <Records
        rows={hospital.doctors}
        columns={[
          'name',
          'specialization',
          'branch_name',
          'consultation_fee_paise',
          ['Sessions', (r) => r.schedules.filter((s: Row) => s.is_active).length],
        ]}
        action="Schedule"
        title={(r) => r.name}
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
              <Records
                rows={schedules}
                columns={[
                  'day_of_week',
                  'start_time',
                  'end_time',
                  'consultation_fee_paise',
                  'max_patients',
                ]}
                empty="No scheduled sessions"
              />
              <Edit
                label="Edit schedule"
                kind="solid"
                path={path + '/doctors/' + r.id + '/schedule'}
                method="put"
                initial={schedules.length ? { schedules } : {}}
                note={'Replace the weekly schedule for ' + r.name + '. Include every session to keep.'}
                fields={[
                  repeated(
                    'schedules',
                    'Session',
                    [
                      branch,
                      select('day_of_week', 'Weekday', days, true),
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
                  return d;
                }}
              />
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
