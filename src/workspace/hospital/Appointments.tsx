import React, { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { Plus } from 'lucide-react-native';
import {
  Act,
  Col,
  Dialog,
  Field,
  Line,
  Page,
  Pager,
  Panel,
  Problem,
  Status,
  T,
  Tabs,
  TimeInput,
  useSpace,
} from '../ui';
import { formatTime12, isDay, notify, useJob, type Row } from '../data';
import { Records } from '../owner/Display';
import {
  HospitalScope,
  hospitalWrite,
  todayIso,
  useHospitalPaginated,
  useHospitalQuery,
  type HospitalScopeValue,
} from './shared';

export function runArriveAndQueue(job: ReturnType<typeof useJob>, appointmentId: string) {
  return job.run(async () => {
    const res = await hospitalWrite(`/hospital/appointments/${appointmentId}/arrive`, 'post', {
      add_to_queue: true,
    });
    if (res?.queue_entry?.token_number) {
      notify(`Checked in with token ${res.queue_entry.token_number}.`);
    }
  }, 'Patient arrived and added to queue.');
}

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
            'appointment_date|Date|0.95',
            'slot_start_time|Start|0.75',
            'slot_end_time|End|0.75',
            'patient_name|Patient|0.85',
            'patient_code|Patient ID|1.2',
            'doctor_name|Doctor|0.9',
            'appointment_type|Type|1',
            'status||0.85',
          ]}
          actionsWeight={2.8}
          inline={(r) => (
            <Line style={{ gap: 6 }}>
              {r.status === 'BOOKED' && (
                <Act
                  compact
                  label="Confirm"
                  kind="outline"
                  busy={job.pending}
                  onPress={() =>
                    job.run(
                      () => hospitalWrite(`/hospital/appointments/${r.id}/confirm`, 'post'),
                      'Appointment confirmed.',
                    )
                  }
                />
              )}
              {['BOOKED', 'CONFIRMED'].includes(r.status) && (
                <>
                  <Act
                    compact
                    label="Arrive & queue"
                    kind="solid"
                    busy={job.pending}
                    onPress={() => runArriveAndQueue(job, r.id)}
                  />
                  <Act compact label="Reschedule" kind="outline" onPress={() => setReschedTarget(r)} />
                  <Act
                    compact
                    label="No-show"
                    kind="quiet"
                    busy={job.pending}
                    onPress={() =>
                      job.run(
                        () => hospitalWrite(`/hospital/appointments/${r.id}/no-show`, 'post'),
                        'Marked no-show.',
                      )
                    }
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
        {pagination && <Pager page={pagination.page} pages={pagination.totalPages} setPage={setPage} />}
      </Status>

      {bookOpen && <BookAppointmentModal scope={scope} onClose={() => setBookOpen(false)} />}

      {reschedTarget && (
        <RescheduleAppointmentModal
          scope={scope}
          target={reschedTarget}
          onClose={() => setReschedTarget(null)}
        />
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
                job.run(async () => {
                  await hospitalWrite(`/hospital/appointments/${cancelTarget.id}/cancel`, 'post', { reason });
                  setCancelTarget(null);
                }, 'Appointment cancelled.')
              }
            />
          </Line>
        </Dialog>
      )}
    </>
  );
}

function useDoctorSlots(scope: HospitalScopeValue, doctorId: string, date: string) {
  const validDate = isDay(date);
  const query = useHospitalQuery(
    `/hospital/doctors/${doctorId}/slots`,
    { hospital_id: scope.hospitalId, branch_id: scope.branchId, date },
    Boolean(scope.hospitalId && doctorId && validDate),
  );
  const allSlots: Row[] = query.data?.slots || [];
  const openSlots = allSlots.filter((s: Row) => s.available);
  const reasonCode: string | undefined = query.data?.reason;
  const blocked = reasonCode === 'DOCTOR_ON_APPROVED_LEAVE' || reasonCode === 'DOCTOR_INACTIVE';
  return { validDate, query, allSlots, openSlots, reasonCode, blocked };
}

function validateSlotInput(opts: {
  doctorId: string;
  date: string;
  slotTime: string;
  requireTime?: boolean;
  override?: boolean;
  overrideReason?: string;
  slots: ReturnType<typeof useDoctorSlots>;
}): string | undefined {
  if (!opts.doctorId) throw Error('Select a doctor.');
  if (!isDay(opts.date)) throw Error('Enter a valid date (YYYY-MM-DD).');
  if (opts.slots.query.isPending) throw Error('Checking doctor schedule. Please wait a moment.');
  if (opts.slots.query.isError) throw Error('Reload the doctor schedule before booking.');
  if (opts.slots.reasonCode === 'DOCTOR_ON_APPROVED_LEAVE') {
    throw Error('Doctor is on approved leave on this date. Choose another doctor or date.');
  }
  if (opts.slots.reasonCode === 'DOCTOR_INACTIVE') {
    throw Error('Doctor is inactive and cannot accept appointments.');
  }
  const time = opts.slotTime.trim();
  if (opts.override) {
    if (!opts.overrideReason?.trim()) {
      throw Error('Enter an override reason.');
    }
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
      throw Error('Enter time in 24-hour HH:MM format (e.g. 09:30).');
    }
    return time || undefined;
  }
  if (!opts.slots.allSlots.length) {
    throw Error('No consultation schedule configured for this date.');
  }
  if (time || opts.requireTime) {
    if (!opts.slots.openSlots.some((s) => s.start_time === time)) {
      throw Error('Select one of the available slots.');
    }
    return time;
  }
  return undefined;
}

function SlotSelection({
  rescheduling = false,
  dateLabel,
  date,
  onDateChange,
  doctorId,
  slotTime,
  onSlotTimeChange,
  override,
  onOverrideChange,
  overrideReason,
  onOverrideReasonChange,
  slots,
  aside,
}: {
  rescheduling?: boolean;
  dateLabel: string;
  date: string;
  onDateChange: (v: string) => void;
  doctorId: string;
  slotTime: string;
  onSlotTimeChange: (v: string) => void;
  override?: boolean;
  onOverrideChange?: (v: boolean) => void;
  overrideReason?: string;
  onOverrideReasonChange?: (v: string) => void;
  slots: ReturnType<typeof useDoctorSlots>;
  aside?: ReactNode;
}) {
  const { c } = useSpace();
  const [customTime, setCustomTime] = useState(false);
  const { validDate, query, allSlots, reasonCode, blocked } = slots;
  const { openSlots } = slots;
  const slotLabel = (s: Row) => `${formatTime12(s.start_time)} – ${formatTime12(s.end_time)}`;
  const selected = openSlots.find((s) => s.start_time === slotTime);
  const sessionStart = allSlots[0]?.start_time;
  const sessionEnd = allSlots[allSlots.length - 1]?.end_time;
  const unavailableMessage =
    reasonCode === 'DOCTOR_ON_APPROVED_LEAVE'
      ? 'This doctor is on approved leave on the selected date. Choose another doctor or date.'
      : reasonCode === 'DOCTOR_INACTIVE'
        ? 'This doctor is currently inactive and cannot accept appointments.'
        : 'No consultation schedule is configured for this date. Ask an owner to add weekly sessions under Hospitals → Doctors, or use schedule override below.';

  const dateInput = (
    <Col style={{ gap: 5, flexGrow: 1, flexBasis: aside ? 220 : undefined }}>
      <Field
        label={dateLabel}
        placeholder="YYYY-MM-DD"
        value={date}
        onChange={(v) => {
          onDateChange(v);
          onSlotTimeChange('');
          setCustomTime(false);
          onOverrideChange?.(false);
          onOverrideReasonChange?.('');
        }}
      />
      {date.trim().length > 0 && !validDate && (
        <T size={12} color={c.danger}>
          Enter a valid calendar date as YYYY-MM-DD.
        </T>
      )}
    </Col>
  );

  return (
    <>
      {aside ? (
        <Line style={{ alignItems: 'flex-start' }}>
          {dateInput}
          <View style={{ flexGrow: 1, flexBasis: 220, minWidth: 0 }}>{aside}</View>
        </Line>
      ) : (
        dateInput
      )}
      {Boolean(doctorId && validDate) &&
        (query.isPending ? (
          <T muted size={13}>
            Checking doctor schedule…
          </T>
        ) : query.error ? (
          <Problem error={query.error} retry={query.refetch} />
        ) : (
          <>
            {allSlots.length > 0 && !override ? (
              <Panel>
                <T size={13} bold>
                  {`Doctor available · ${formatTime12(sessionStart)} – ${formatTime12(sessionEnd)}`}
                </T>
                <T size={12} muted>
                  {rescheduling ? 'Choose an available time to reschedule.' : 'Leave the time unset to join the session queue.'}
                </T>
              </Panel>
            ) : allSlots.length === 0 && !override ? (
              <Panel style={{ backgroundColor: c.warningLight, borderColor: c.warning }}>
                <T size={13} color={c.warning}>
                  {unavailableMessage}
                </T>
              </Panel>
            ) : null}
            {!blocked && allSlots.length > 0 && !override && (
              <>
                {!rescheduling && (
                  <Act
                    label={customTime ? 'Use automatic turn time' : 'Set specific time (optional)'}
                    kind="outline"
                    onPress={() => {
                      onSlotTimeChange('');
                      setCustomTime(!customTime);
                    }}
                  />
                )}
                {(rescheduling || customTime) && (openSlots.length ? (
                  <Tabs
                    items={openSlots.map(slotLabel)}
                    value={selected ? slotLabel(selected) : ''}
                    onChange={(label) => {
                      const match = openSlots.find((s) => slotLabel(s) === label);
                      if (match) onSlotTimeChange(match.start_time);
                    }}
                  />
                ) : (
                  <T muted size={13}>No fixed times are available for this date.</T>
                ))}
              </>
            )}
            {!blocked && onOverrideChange && onOverrideReasonChange && (
              <>
                <Line>
                  <Act
                    label={override ? 'Schedule override enabled ✓' : 'Use schedule override'}
                    kind={override ? 'solid' : 'outline'}
                    onPress={() => {
                      onSlotTimeChange('');
                      onOverrideReasonChange('');
                      onOverrideChange(!override);
                    }}
                  />
                </Line>
                {override && (
                  <>
                    <TimeInput label="Custom start time (optional)" value={slotTime} onChange={onSlotTimeChange} />
                    <Field
                      label="Override reason *"
                      value={overrideReason || ''}
                      onChange={onOverrideReasonChange}
                    />
                  </>
                )}
              </>
            )}
          </>
        ))}
    </>
  );
}

function RescheduleAppointmentModal({
  scope,
  target,
  onClose,
}: {
  scope: HospitalScopeValue;
  target: Row;
  onClose: () => void;
}) {
  const job = useJob();
  const [newDate, setNewDate] = useState(() => String(target.appointment_date).slice(0, 10));
  const [newTime, setNewTime] = useState('');
  const [reason, setReason] = useState('');
  const slots = useDoctorSlots(scope, target.doctor_id, newDate);

  return (
    <Dialog
      open
      title="Reschedule appointment"
      maxWidth={680}
      close={() => {
        if (!job.pending) onClose();
      }}
      footer={
        <>
          <Act
            label="Save reschedule"
            kind="solid"
            busy={job.pending}
            disabled={slots.blocked || slots.query.isPending || slots.query.isError}
            onPress={() =>
              job.run(async () => {
                const validTime = validateSlotInput({
                  doctorId: target.doctor_id,
                  date: newDate,
                  slotTime: newTime,
                  requireTime: true,
                  slots,
                });
                if (reason.trim().length < 3)
                  throw Error('Enter a rescheduling reason (at least 3 characters).');
                const fresh = await slots.query.refetch({ throwOnError: true });
                if (!fresh.data?.slots?.some((s: Row) => s.start_time === validTime && s.available))
                  throw Error('This slot is no longer available. Select another time.');
                await hospitalWrite(`/hospital/appointments/${target.id}/reschedule`, 'post', {
                  appointment_date: newDate,
                  slot_start_time: validTime,
                  reason: reason.trim(),
                });
                onClose();
              }, 'Appointment rescheduled.')
            }
          />
          {!!job.error && (
            <View style={{ width: '100%' }}>
              <Problem error={job.error} />
            </View>
          )}
        </>
      }
    >
      <SlotSelection
        rescheduling
        dateLabel="New date (YYYY-MM-DD)"
        date={newDate}
        onDateChange={setNewDate}
        doctorId={target.doctor_id}
        slotTime={newTime}
        onSlotTimeChange={setNewTime}
        slots={slots}
        aside={<Field label="Reason for rescheduling *" value={reason} onChange={setReason} />}
      />
    </Dialog>
  );
}

export function BookAppointmentModal({ scope, onClose }: { scope: HospitalScopeValue; onClose: () => void }) {
  const job = useJob();
  const [mode, setMode] = useState<'New patient' | 'Existing patient'>('New patient');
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
  const docsQ = useHospitalQuery<Row[]>(
    '/hospital/doctors',
    {
      hospital_id: scope.hospitalId,
      branch_id: scope.branchId,
      date,
    },
    Boolean(scope.hospitalId && isDay(date)),
  );
  const slots = useDoctorSlots(scope, doctorId, date);

  const doctors: Row[] = docsQ.data || [];
  const patients: Row[] = (patSearch.data?.data || []).slice(0, 5);
  const patient = patients.find((p) => p.id === patientId);
  const doctor = doctors.find((d) => d.doctor_id === doctorId);
  const doctorLabel = (d: Row) =>
    doctors.some((other) => other !== d && other.name === d.name)
      ? `${d.name} · ${d.specialization || ''} · ${d.registration_number || d.doctor_id}`
      : d.name;

  return (
    <Dialog
      open
      drawer
      title="Book hospital appointment"
      close={() => {
        if (!job.pending) onClose();
      }}
      footer={
        <>
          <Act
            label="Book appointment"
            kind="solid"
            busy={job.pending}
            disabled={
              slots.blocked ||
              slots.query.isPending ||
              slots.query.isError ||
              !doctor ||
              docsQ.isError ||
              (mode === 'Existing patient' && (!patient || patSearch.isError))
            }
            onPress={() =>
              job.run(async () => {
                if (mode === 'Existing patient' && !patient) throw Error('Select a patient.');
                if (!doctor) throw Error('Select a doctor.');
                if (mode === 'New patient' && (!newName.trim() || !newMobile.trim())) {
                  throw Error('Enter patient full name and mobile number.');
                }
                const validTime = validateSlotInput({
                  doctorId,
                  date,
                  slotTime,
                  override,
                  overrideReason,
                  slots,
                });
                await hospitalWrite('/hospital/appointments', 'post', {
                  hospital_id: scope.hospitalId,
                  branch_id: scope.branchId,
                  ...(mode === 'Existing patient'
                    ? { patient_id: patient!.id }
                    : { new_patient: { full_name: newName.trim(), mobile_number: newMobile.trim() } }),
                  doctor_id: doctorId,
                  appointment_date: date,
                  ...(validTime ? { slot_start_time: validTime } : {}),
                  notes: notes || null,
                  schedule_override: override,
                  override_reason: override ? overrideReason.trim() : null,
                });
                onClose();
              }, 'Appointment booked.')
            }
          />
          {!!job.error && (
            <View style={{ width: '100%' }}>
              <Problem error={job.error} />
            </View>
          )}
        </>
      }
    >
      <Tabs
        items={['New patient', 'Existing patient']}
        value={mode}
        onChange={(v) => {
          if (v !== mode) setPatientId('');
          setMode(v as typeof mode);
        }}
      />
      {mode === 'Existing patient' ? (
        <>
          <Field
            label="Search patient"
            value={patQ}
            onChange={(value) => {
              setPatientId('');
              setPatQ(value);
            }}
          />
          <Problem error={patSearch.error} retry={patSearch.refetch} />
          {patients.length > 0 && (
            <Tabs
              items={patients.map((p) => `${p.full_name} (${p.patient_code})`)}
              value={patient ? `${patient.full_name} (${patient.patient_code})` : ''}
              onChange={(label) => {
                const m = patients.find((p) => `${p.full_name} (${p.patient_code})` === label);
                if (m) setPatientId(m.id);
              }}
            />
          )}
        </>
      ) : (
        <Line>
          <Field
            label="Patient full name *"
            value={newName}
            onChange={setNewName}
            style={{ flexGrow: 1, flexBasis: 220 }}
          />
          <Field
            label="Mobile number *"
            value={newMobile}
            onChange={setNewMobile}
            style={{ flexGrow: 1, flexBasis: 220 }}
          />
        </Line>
      )}
      {docsQ.error ? (
        <Problem error={docsQ.error} retry={docsQ.refetch} />
      ) : doctors.length > 0 ? (
        <>
          <T bold size={13}>
            Select doctor
          </T>
          <Tabs
            items={doctors.map(doctorLabel)}
            value={doctor ? doctorLabel(doctor) : ''}
            onChange={(name) => {
              const d = doctors.find((item) => doctorLabel(item) === name);
              if (d) {
                setDoctorId(d.doctor_id);
                setSlotTime('');
                setOverride(false);
                setOverrideReason('');
              }
            }}
          />
        </>
      ) : !docsQ.isPending && isDay(date) ? (
        <T muted size={13}>
          No active doctors configured for this hospital.
        </T>
      ) : null}
      <SlotSelection
        dateLabel="Appointment date (YYYY-MM-DD)"
        date={date}
        onDateChange={setDate}
        doctorId={doctorId}
        slotTime={slotTime}
        onSlotTimeChange={setSlotTime}
        override={override}
        onOverrideChange={setOverride}
        overrideReason={overrideReason}
        onOverrideReasonChange={setOverrideReason}
        slots={slots}
        aside={<Field label="Administrative notes" value={notes} onChange={setNotes} />}
      />
    </Dialog>
  );
}
