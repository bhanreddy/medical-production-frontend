import React, { useEffect, useState } from 'react';
import { VisitHistory } from './VisitHistory';
import { useLocalSearchParams } from 'expo-router';
import { Page, Status, T, Line, Act, Field, Col } from '../ui';
import { Edit } from '../owner/Forms';
import { Records, Section, Facts, Jump } from '../owner/Display';
import { field, human, select, reason, amount, positive } from '../owner/model';
import { useResource } from '../owner/api';
import { useWork } from './context';
import { useDelay, type Row } from '../data';

const entries: Record<string, string[]> = {
  clinical: ['CONSULTATION', 'DIAGNOSIS', 'REFERRAL', 'ADMISSION_REQUEST', 'ROUNDS', 'DISCHARGE_SUMMARY'],
  nursing: [
    'TRIAGE',
    'VITALS',
    'CARE_PLAN',
    'MEDICATION',
    'OBSERVATION',
    'FLUID_BALANCE',
    'PROCEDURE',
    'HANDOVER',
  ],
  emergency: ['EMERGENCY_TRIAGE', 'STABILIZATION', 'DISPOSITION'],
  icu: ['ICU_OBSERVATIONS', 'VENTILATION', 'ESCALATION'],
  theatre: ['CONSENT', 'CHECKLIST', 'ANAESTHESIA', 'OPERATION', 'RECOVERY', 'CONSUMABLES'],
};
const detailLabels: Record<string, string> = {
  VITALS: 'Observations and context',
  MEDICATION: 'Order, medicine, dose, route, time and outcome',
  TRIAGE: 'Presenting concerns, observations and priority',
  HANDOVER: 'Current status, risks, pending tasks and next shift',
  CONSULTATION: 'History, examination, assessment and plan',
  DISCHARGE_SUMMARY: 'Diagnosis, course, medicines and follow-up',
  FLUID_BALANCE: 'Interval and fluid notes',
  CHECKLIST: 'Procedure, site, team and checklist results',
  VENTILATION: 'Time, device, settings, readings and units',
  ANAESTHESIA: 'Time, agents, doses, observations and events',
};
const vitals = [
  field('temperature_c', 'Temperature (°C)', 'decimal'),
  field('pulse_bpm', 'Pulse (beats/min)', 'number', false, { min: 0 }),
  field('respiratory_rate', 'Respiratory rate (breaths/min)', 'number', false, { min: 0 }),
  field('spo2_percent', 'Oxygen saturation (%)', 'decimal', false, { min: 0, max: 100 }),
  field('systolic_mmhg', 'Systolic pressure (mmHg)', 'number', false, { min: 0 }),
  field('diastolic_mmhg', 'Diastolic pressure (mmHg)', 'number', false, { min: 0 }),
];
const fluid = [
  field('intake_ml', 'Intake (mL)', 'decimal', false, { min: 0 }),
  field('output_ml', 'Output (mL)', 'decimal', false, { min: 0 }),
];
const readings = (kind: string) =>
  kind === 'FLUID_BALANCE'
    ? fluid
    : ['TRIAGE', 'EMERGENCY_TRIAGE', 'VITALS', 'ICU_OBSERVATIONS'].includes(kind)
      ? vitals
      : [];
function entryFields(kind: string) {
  return [
    ...(readings(kind).length
      ? [field('observed_at', 'Time observed', 'datetime', true), ...readings(kind)]
      : []),
    field('details', detailLabels[kind] || 'Clinical notes', 'notes', true, { min: 3, max: 8000 }),
  ];
}
function signedEntry(d: Row, visit_id: string, replaces_id?: string) {
  const { details, kind, observed_at, ...measurements } = d;
  if (['VITALS', 'ICU_OBSERVATIONS', 'FLUID_BALANCE'].includes(kind) && !Object.keys(measurements).length)
    throw Error('Enter at least one measurement.');
  return {
    kind,
    visit_id,
    replaces_id,
    details,
    observed_at,
    measurements: readings(kind).length ? measurements : undefined,
  };
}
const base = '/hospital/clinical';
const orderPath = '/hospital/diagnostics/jobs';
export function PatientDesk({ desk }: { desk: string }) {
  const { visit: initialVisit } = useLocalSearchParams<{ visit?: string }>();
  const [query, set] = useState('');
  const [selected, open] = useState(() => (typeof initialVisit === 'string' ? initialVisit : ''));
  useEffect(() => {
    if (typeof initialVisit === 'string' && initialVisit) open(initialVisit);
  }, [initialVisit]);
  const q = useResource(base + '/worklist', { q: useDelay(query) }, true, 30000);
  const visits: Row[] = q.data?.visits || [];
  const listed = visits.find((r) => r.id === selected);
  const direct = useResource(
    base + '/visits/' + selected,
    undefined,
    !!selected && !listed && desk === 'clinical',
    30000,
  );
  const v = listed || direct.data;
  if (selected && !listed && desk === 'clinical')
    return (
      <>
        <Act label="Change patient" onPress={() => open('')} />
        <Status query={direct}>
          {v && (
            <>
              <T bold>
                {v.full_name} · {v.patient_code} · {v.visit_number}
              </T>
              <Chart key={v.id} v={v} desk={desk} />
            </>
          )}
        </Status>
      </>
    );
  return (
    <Status query={q}>
      {v ? (
        <>
          <Section
            title={v.full_name + ' · ' + v.patient_code}
            action={<Act compact label="Change patient" kind="outline" onPress={() => open('')} />}
          >
            <T bold>
              {v.visit_number} · {String(v.visit_date).slice(0, 10)} · {human(v.visit_status)}
            </T>
          </Section>
          {desk === 'assignments' ? (
            <Assignment v={v} staff={q.data?.staff || []} />
          ) : desk === 'ledger' ? (
            <Balance v={v} />
          ) : v.assigned ? (
            <Chart key={v.id} v={v} desk={desk} />
          ) : (
            <Section title="Outside your care team">
              <T>Emergency access lasts 30 minutes. Your identity and reason are recorded for review.</T>
              <Edit
                drawer
                danger
                label="Request emergency access"
                path={base + '/access'}
                note={v.full_name + ' · ' + v.patient_code}
                fields={[reason]}
                body={(d) => ({ ...d, kind: 'EMERGENCY', visit_id: v.id })}
              />
            </Section>
          )}
        </>
      ) : (
        <Section title="Patient visits">
          <Field
            label="Search by name or enter an exact patient or visit ID for emergency access"
            value={query}
            onChange={set}
          />
          <Records
            rows={visits}
            columns={['patient_code', 'full_name', 'visit_number', 'visit_date', 'visit_status']}
            empty="No matching visits. Check the branch and care team assignment."
            inline={(r) => <Act compact label="Open visit" onPress={() => open(r.id)} />}
          />
        </Section>
      )}
    </Status>
  );
}
function Assignment({ v, staff }: { v: Row; staff: Row[] }) {
  return (
    <Section title="Care team">
      <T>
        Outpatient assignments last 24 hours. Inpatient assignments end at discharge. End access when handing
        over care.
      </T>
      <Edit
        drawer
        label="Manage assignment"
        path={base + '/access'}
        fields={[
          select(
            'employee_id',
            'Staff member',
            staff.map((s) => ({ value: s.id, label: s.full_name + ' · ' + human(s.role) })),
            true,
          ),
          select(
            'kind',
            'Action',
            [
              { value: 'TEAM', label: 'Assign to care team' },
              { value: 'END', label: 'End access' },
            ],
            true,
          ),
          reason,
        ]}
        body={(d) => ({ ...d, visit_id: v.id })}
      />
    </Section>
  );
}
function Chart({ v, desk }: { v: Row; desk: string }) {
  const w = useWork().active!;
  const q = useResource<Row[]>(base + '/chart/' + v.id, undefined, true, 30000);
  const can = (key: string) => w.permissions.includes(key);
  const path = base + '/visits/' + v.id;
  const history = useResource(path + '/history', undefined, desk === 'clinical', 20000);
  const kinds = entries[desk].filter((k) =>
    k === 'MEDICATION'
      ? can('clinical.administer')
      : desk === 'nursing'
        ? can('clinical.nursing')
        : desk === 'clinical' || ['ANAESTHESIA', 'OPERATION', 'DISPOSITION'].includes(k)
          ? can('hospital.doctor.operate')
          : true,
  );
  const orders = [
    ...(can('clinical.order') ? ['LAB', 'IMAGING'] : []),
    ...(can('clinical.prescribe') && !history.data?.enabled ? ['PRESCRIPTION'] : []),
    ...(w.modules.includes('acute') && can('hospital.doctor.operate') ? ['THEATRE'] : []),
  ];
  return (
    <Status query={q}>
      <Line>
        {!!kinds.length && (
          <Edit
            drawer
            label="Add signed entry"
            submit="Sign entry"
            kind="solid"
            path={'/hospital/' + desk + '/entries'}
            note={v.full_name + ' · ' + v.patient_code + ' · Signed entries can only be amended.'}
            fields={(d) => [select('kind', 'Entry type', kinds, true), ...entryFields(d.kind)]}
            body={(d) => signedEntry(d, v.id)}
          />
        )}
        {!!orders.length && (
          <Edit
            drawer
            label="Place order"
            path={orderPath}
            fields={(d) => [
              select('kind', 'Order type', orders, true),
              field(
                'title',
                d.kind === 'PRESCRIPTION'
                  ? 'Medicine, strength, dose, route and duration'
                  : 'Test or procedure and instructions',
                'notes',
                true,
              ),
              field('quantity', 'Prescribed quantity', 'number', true, {
                min: 1,
                when: (r) => r.kind === 'PRESCRIPTION',
              }),
              field('scheduled_at', 'Scheduled time', 'datetime', true, { when: (r) => r.kind === 'THEATRE' }),
            ]}
            body={(d) => ({ ...d, visit_id: v.id })}
          />
        )}
        {can('hospital.doctor.operate') && (
          <Edit
            drawer
            label="Recommend revisit"
            path="/hospital/doctor-contract/revisits"
            fields={[
              field('recommended_date', 'Review date', 'date', true),
              field('recommended_notes', 'Instructions', 'notes'),
            ]}
            body={(d) => ({ ...d, patient_id: v.patient_id, original_visit_id: v.id })}
          />
        )}
      </Line>
      {desk === 'clinical' && (
        <VisitHistory path={path} visit={v.id} query={history} canPrescribe={can('clinical.prescribe')} />
      )}
      <Section title="Signed patient history">
        <Records
          drawer
          rows={q.data}
          columns={['created_at', 'kind', 'recorded_by', 'details']}
          details={(r) => (
            <>
              <Facts
                row={r}
                keys={[
                  'kind',
                  'observed_at',
                  'measurements',
                  'details',
                  'recorded_by',
                  'created_at',
                  'replaces_id',
                ]}
              />
              {r.can_amend && r.visit_id === v.id && kinds.includes(r.kind) && (
                <Edit
                  drawer
                  label="Add amendment"
                  path={'/hospital/' + desk + '/entries'}
                  note="Describe the correction and give the reason. The original stays on the chart."
                  fields={entryFields(r.kind)}
                  initial={{ ...r.measurements, observed_at: r.observed_at }}
                  body={(d) => signedEntry({ ...d, kind: r.kind }, v.id, r.id)}
                />
              )}
            </>
          )}
        />
      </Section>
    </Status>
  );
}
function Balance({ v }: { v: Row }) {
  const q = useResource(base + '/balance/' + v.id);
  return (
    <Status query={q}>
      <Section
        title={'Encounter balance · ' + amount(q.data?.balance)}
        action={
          <Edit
            drawer
            label="Record transaction"
            path={base + '/balance'}
            note={v.full_name + ' · ' + v.visit_number}
            fields={[
              select(
                'kind',
                'Transaction',
                [
                  'DEPOSIT',
                  'CHARGE',
                  'PACKAGE',
                  'PAYMENT',
                  ...(!useWork().active?.employee_id ? ['REFUND'] : []),
                ],
                true,
              ),
              field('description', 'Description', 'text', true),
              select('payment_method', 'Payment method', ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER'], true, {
                when: (r) => ['DEPOSIT', 'PAYMENT', 'REFUND'].includes(r.kind),
              }),
              positive('amount_paise', 'Amount (₹)'),
              field('reference', 'Unique receipt or charge reference', 'text', true),
            ]}
            body={(d) => ({ ...d, visit_id: v.id })}
          />
        }
      >
        <T>Consultation invoices due separately · {amount(q.data?.consultation_due)}</T>
        <Jump path="/hospital/billing" label="Consultation billing" />
        <Records
          rows={q.data?.rows}
          columns={['created_at', 'kind', 'description', 'amount_paise', 'reference']}
        />
      </Section>
    </Status>
  );
}
export function Beds() {
  const w = useWork().active!;
  const q = useResource<Row[]>('/hospital/admissions/beds', undefined, true, 15000);
  const visits = useResource(base + '/worklist', undefined, w.permissions.includes('hospital.admissions'));
  const vacant = (q.data || [])
    .filter((r) => r.status === 'AVAILABLE')
    .map((b) => ({ value: b.id, label: b.ward + ' · ' + b.label }));
  return (
    <Status query={q}>
      <Line>
        {w.permissions.includes('hospital.config.manage') && (
          <Edit
            drawer
            label="Add bed"
            path="/hospital/admissions/beds"
            fields={[field('ward', 'Ward', 'text', true), field('label', 'Bed number', 'text', true)]}
          />
        )}
        {w.permissions.includes('hospital.admissions') && (
          <Edit
            drawer
            label="Admit patient"
            kind="solid"
            path="/hospital/admissions/move"
            fields={[
              select(
                'visit_id',
                'Patient visit',
                (visits.data?.visits || []).map((v: Row) => ({
                  value: v.id,
                  label: v.full_name + ' · ' + v.patient_code + ' · ' + v.visit_number,
                })),
                true,
              ),
              select('bed_id', 'Available bed', vacant, true),
            ]}
            body={(d) => ({ ...d, action: 'ADMIT' })}
          />
        )}
      </Line>
      <Section title="Bed board">
        <Records
          rows={q.data}
          columns={['ward', 'label', 'status', 'full_name', 'patient_code', 'visit_number']}
          inline={(r) =>
            r.visit_id && w.permissions.includes('hospital.admissions') ? (
              <Edit
                drawer
                label="Transfer or discharge"
                path="/hospital/admissions/move"
                note={r.full_name + ' · ' + r.patient_code + ' · ' + r.label}
                fields={[
                  select('action', 'Action', ['TRANSFER', 'DISCHARGE'], true),
                  select('bed_id', 'Available bed', vacant, true, { when: (d) => d.action === 'TRANSFER' }),
                ]}
                body={(d) => ({ ...d, visit_id: r.visit_id })}
              />
            ) : null
          }
        />
      </Section>
    </Status>
  );
}
