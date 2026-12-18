import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { Act, Dialog, Field, Line, Page, Pager, Problem, Status, T, Tabs } from '../ui';
import { notify, useJob, type Row } from '../data';
import { Records } from '../owner/Display';
import {
  HospitalScope,
  hospitalWrite,
  todayIso,
  useHospitalPaginated,
  useHospitalQuery,
  type HospitalScopeValue,
} from './shared';

export function HospitalAppointments() {
  const [page, setPage] = useState(1);
  return (
    <Page title="Appointments" subtitle="Book, confirm, reschedule, mark arrival, or cancel appointments">
      <HospitalScope dates doctorFilter>
        {(scope) => <AppointmentsBody scope={scope} page={page} setPage={setPage} />}
      </HospitalScope>
    </Page>
  );
}

function AppointmentsBody({
  scope,
  page,
  setPage,
}: {
  scope: HospitalScopeValue;
  page: number;
  setPage: (p: number) => void;
}) {
  const [bookOpen, setBookOpen] = useState(false);
  const [reschedTarget, setReschedTarget] = useState<Row | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Row | null>(null);
  const [reason, setReason] = useState('');
  const [newDate, setNewDate] = useState(() => todayIso());
  const [newTime, setNewTime] = useState('10:00');
  const job = useJob();

  const q = useHospitalPaginated('/hospital/appointments', { ...scope.params, page, limit: 25 });
  const rows: Row[] = q.data?.data || [];
  const pagination = q.data?.pagination;

  return (
    <>
      <Line>
        <Act label="Book appointment" icon={Plus} kind="solid" onPress={() => setBookOpen(true)} />
      </Line>
      <Status query={q}>
        <Records
          rows={rows}
          empty="No appointments in selected range"
          columns={[
            'appointment_date|Date',
            'slot_start_time|Start',
            'slot_end_time|End',
            'patient_name|Patient',
            'patient_code|Patient ID',
            'doctor_name|Doctor',
            'appointment_type|Type',
            'status',
          ]}
          inline={(r) => (
            <Line>
              {r.status === 'BOOKED' && (
                <Act
                  compact
                  label="Confirm"
                  kind="outline"
                  busy={job.pending}
                  onPress={() => job.run(() => hospitalWrite(`/hospital/appointments/${r.id}/confirm`, 'post'), 'Appointment confirmed.')}
                />
              )}
              {['BOOKED', 'CONFIRMED'].includes(r.status) && (
                <>
                  <Act
                    compact
                    label="Arrive & queue"
                    kind="solid"
                    busy={job.pending}
                    onPress={() =>
                      job.run(
                        async () => {
                          const res = await hospitalWrite(`/hospital/appointments/${r.id}/arrive`, 'post', { add_to_queue: true });
                          if (res?.queue_entry?.token_number) {
                            notify(`Checked in with token ${res.queue_entry.token_number}.`);
                          }
                        },
                        'Patient arrived and added to queue.',
                      )
                    }
                  />
                  <Act
                    compact
                    label="Reschedule"
                    kind="outline"
                    onPress={() => {
                      setNewDate(String(r.appointment_date).slice(0, 10));
                      setNewTime(r.slot_start_time);
                      setReason('');
                      setReschedTarget(r);
                    }}
                  />
                  <Act
                    compact
                    label="No-show"
                    kind="quiet"
                    busy={job.pending}
                    onPress={() => job.run(() => hospitalWrite(`/hospital/appointments/${r.id}/no-show`, 'post'), 'Marked no-show.')}
                  />
                  <Act
                    compact
                    label="Cancel"
                    kind="quiet"
                    onPress={() => {
                      setReason('');
                      setCancelTarget(r);
                    }}
                  />
                </>
              )}
            </Line>
          )}
        />
        {pagination && (
          <Pager page={pagination.page} pages={pagination.totalPages} setPage={setPage} />
        )}
      </Status>

      {bookOpen && <BookAppointmentModal scope={scope} onClose={() => setBookOpen(false)} />}

      {reschedTarget && (
        <Dialog open title="Reschedule appointment" close={() => setReschedTarget(null)}>
          <Problem error={job.error} />
          <Field label="New date (YYYY-MM-DD)" value={newDate} onChange={setNewDate} />
          <Field label="New start time (HH:MM)" value={newTime} onChange={setNewTime} />
          <Field label="Reason for rescheduling *" value={reason} onChange={setReason} />
          <Line>
            <Act label="Close" kind="outline" onPress={() => setReschedTarget(null)} />
            <Act
              label="Save reschedule"
              kind="solid"
              busy={job.pending}
              onPress={() =>
                job.run(
                  async () => {
                    await hospitalWrite(`/hospital/appointments/${reschedTarget.id}/reschedule`, 'post', {
                      appointment_date: newDate,
                      slot_start_time: newTime,
                      reason,
                    });
                    setReschedTarget(null);
                  },
                  'Appointment rescheduled.',
                )
              }
            />
          </Line>
        </Dialog>
      )}

      {cancelTarget && (
        <Dialog open title="Cancel appointment" close={() => setCancelTarget(null)}>
          <Problem error={job.error} />
          <Field label="Cancellation reason *" value={reason} onChange={setReason} />
          <Line>
            <Act label="Close" kind="outline" onPress={() => setCancelTarget(null)} />
            <Act
              label="Confirm cancel"
              kind="solid"
              busy={job.pending}
              onPress={() =>
                job.run(
                  async () => {
                    await hospitalWrite(`/hospital/appointments/${cancelTarget.id}/cancel`, 'post', { reason });
                    setCancelTarget(null);
                  },
                  'Appointment cancelled.',
                )
              }
            />
          </Line>
        </Dialog>
      )}
    </>
  );
}

function BookAppointmentModal({ scope, onClose }: { scope: HospitalScopeValue; onClose: () => void }) {
  const job = useJob();
  const [mode, setMode] = useState<'Existing patient' | 'New patient'>('Existing patient');
  const [patQ, setPatQ] = useState('');
  const [patientId, setPatientId] = useState('');
  const [newName, setNewName] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [date, setDate] = useState(() => todayIso());
  const [slotTime, setSlotTime] = useState('');
  const [notes, setNotes] = useState('');
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');

  const patSearch = useHospitalPaginated(
    '/hospital/patients/search',
    { hospital_id: scope.hospitalId, q: patQ || undefined, limit: 8 },
    mode === 'Existing patient',
  );
  const docsQ = useHospitalQuery<Row[]>('/hospital/doctors', {
    hospital_id: scope.hospitalId,
    branch_id: scope.branchId,
    date,
  });
  const slotsQ = useHospitalQuery(
    `/hospital/doctors/${doctorId}/slots`,
    { hospital_id: scope.hospitalId, branch_id: scope.branchId, date },
    Boolean(doctorId && date),
  );

  const doctors: Row[] = docsQ.data || [];
  const patients: Row[] = patSearch.data?.data || [];
  const openSlots: Row[] = (slotsQ.data?.slots || []).filter((s: Row) => s.available);

  return (
    <Dialog open title="Book hospital appointment" close={onClose}>
      <Problem error={job.error} />
      <Tabs items={['Existing patient', 'New patient']} value={mode} onChange={(v) => setMode(v as any)} />
      {mode === 'Existing patient' ? (
        <>
          <Field label="Search patient" value={patQ} onChange={setPatQ} />
          {patients.length > 0 && (
            <Tabs
              items={patients.slice(0, 5).map((p) => `${p.full_name} (${p.patient_code})`)}
              value={
                (() => {
                  const m = patients.find((p) => p.id === patientId);
                  return m ? `${m.full_name} (${m.patient_code})` : '';
                })()
              }
              onChange={(label) => {
                const m = patients.find((p) => `${p.full_name} (${p.patient_code})` === label);
                if (m) setPatientId(m.id);
              }}
            />
          )}
        </>
      ) : (
        <Line>
          <Field label="Patient full name *" value={newName} onChange={setNewName} style={{ flexGrow: 1 }} />
          <Field label="Mobile number *" value={newMobile} onChange={setNewMobile} style={{ flexGrow: 1 }} />
        </Line>
      )}
      {doctors.length > 0 && (
        <>
          <T bold size={13}>Select doctor</T>
          <Tabs
            items={doctors.map((d) => d.name)}
            value={doctors.find((d) => d.doctor_id === doctorId)?.name || ''}
            onChange={(name) => {
              const d = doctors.find((item) => item.name === name);
              if (d) {
                setDoctorId(d.doctor_id);
                setSlotTime('');
              }
            }}
          />
        </>
      )}
      <Field label="Appointment date (YYYY-MM-DD)" value={date} onChange={setDate} />
      {openSlots.length > 0 ? (
        <>
          <T bold size={13}>Available slots</T>
          <Tabs
            items={openSlots.slice(0, 12).map((s) => `${s.start_time}-${s.end_time}`)}
            value={
              (() => {
                const match = openSlots.find((s) => s.start_time === slotTime);
                return match ? `${slotTime}-${match.end_time}` : '';
              })()
            }
            onChange={(label) => setSlotTime(label.split('-')[0])}
          />
        </>
      ) : (
        <Field label="Slot start time (HH:MM)" value={slotTime} onChange={setSlotTime} />
      )}
      <Field label="Administrative notes" value={notes} onChange={setNotes} />
      <Line>
        <Act
          label={override ? 'Schedule override enabled ✓' : 'Use schedule override'}
          kind={override ? 'solid' : 'outline'}
          onPress={() => setOverride(!override)}
        />
      </Line>
      {override && <Field label="Override reason *" value={overrideReason} onChange={setOverrideReason} />}
      <Line>
        <Act label="Cancel" kind="outline" onPress={onClose} />
        <Act
          label="Book appointment"
          kind="solid"
          busy={job.pending}
          onPress={() =>
            job.run(
              async () => {
                if (!doctorId) throw Error('Select a doctor.');
                if (!slotTime) throw Error('Select or enter a slot time.');
                await hospitalWrite('/hospital/appointments', 'post', {
                  hospital_id: scope.hospitalId,
                  branch_id: scope.branchId,
                  ...(mode === 'Existing patient'
                    ? { patient_id: patientId }
                    : { new_patient: { full_name: newName, mobile_number: newMobile } }),
                  doctor_id: doctorId,
                  appointment_date: date,
                  slot_start_time: slotTime,
                  notes: notes || null,
                  schedule_override: override,
                  override_reason: override ? overrideReason : null,
                });
                onClose();
              },
              'Appointment booked.',
            )
          }
        />
      </Line>
    </Dialog>
  );
}
