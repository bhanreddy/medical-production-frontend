import React, { useState } from 'react';
import { Act, Badge, Dialog, Field, Line, Page, Status, T, grow, useSpace } from '../ui';
import { isDay, type Row } from '../data';
import { Records } from '../owner/Display';
import { amount } from '../owner/model';
import { HospitalScope, todayIso, useHospitalQuery, type HospitalScopeValue } from './shared';

export function HospitalDoctors() {
  return (
    <Page title="Doctor directory & availability" subtitle="Consultation fees, schedules, leave status, and open slots">
      <HospitalScope>
        {(scope) => <DoctorsBody scope={scope} />}
      </HospitalScope>
    </Page>
  );
}

function DoctorsBody({ scope }: { scope: HospitalScopeValue }) {
  const { c } = useSpace();
  const [date, setDate] = useState(() => todayIso());
  const [slotDoc, setSlotDoc] = useState<Row | null>(null);
  const validDate = isDay(date);
  const q = useHospitalQuery<Row[]>(
    '/hospital/doctors/availability',
    {
      hospital_id: scope.hospitalId,
      branch_id: scope.branchId,
      date,
    },
    Boolean(scope.hospitalId && validDate),
  );

  const docs = (q.data || []).map((d) => ({
    ...d,
    fee_display: amount(d.consultation_fee_paise),
    followup_display: amount(d.revisit_fee_paise),
    availability_display: d.on_approved_leave
      ? 'On approved leave'
      : d.is_available_on_date
        ? 'Available'
        : 'No schedule',
  }));

  return (
    <>
      <Line>
        <Field
          label="Check availability date (YYYY-MM-DD)"
          placeholder="YYYY-MM-DD"
          value={date}
          onChange={setDate}
          style={grow}
        />
      </Line>
      {date.trim().length > 0 && !validDate && (
        <T size={12} color={c.danger}>
          Enter a valid calendar date as YYYY-MM-DD.
        </T>
      )}
      <Status query={q}>
        <Records
          rows={docs}
          empty="No doctors configured for this hospital"
          columns={[
            'name|Doctor',
            'specialization',
            'fee_display|Fee',
            'followup_display|Follow-up fee',
            'attendance_status|Attendance',
            'waiting_queue_length|Queue',
            'completed_consultations_today|Completed',
            'availability_display|Availability',
          ]}
          inline={(d) => (
            <Act compact label="View slots" kind="outline" onPress={() => setSlotDoc(d)} />
          )}
        />
      </Status>
      {slotDoc && (
        <DoctorSlotsModal
          scope={scope}
          doctor={slotDoc}
          date={date}
          onClose={() => setSlotDoc(null)}
        />
      )}
    </>
  );
}

function DoctorSlotsModal({
  scope,
  doctor,
  date,
  onClose,
}: {
  scope: HospitalScopeValue;
  doctor: Row;
  date: string;
  onClose: () => void;
}) {
  const reasonLabel: Record<string, string> = {
    NO_SCHEDULE_FOR_DAY: 'No weekly schedule configured for this weekday',
    DOCTOR_ON_APPROVED_LEAVE: 'Doctor is on approved leave on this date',
    DOCTOR_INACTIVE: 'Doctor is currently inactive',
  };
  const q = useHospitalQuery(`/hospital/doctors/${doctor.doctor_id}/slots`, {
    hospital_id: scope.hospitalId,
    branch_id: scope.branchId,
    date,
  }, Boolean(scope.hospitalId && isDay(date)));
  return (
    <Dialog open title={`Slots: ${doctor.name} (${date})`} close={onClose}>
      <Status query={q}>
        {q.data && (
          <>
            {!q.data.available && (
              <Badge tone="warning">
                {(q.data.reason && reasonLabel[q.data.reason]) || q.data.reason || 'Unavailable'}
              </Badge>
            )}
            <Records
              rows={(q.data.slots || []).map((s: Row) => ({
                ...s,
                fee: amount(s.consultation_fee_paise),
                status: s.available ? `${s.remaining_capacity} open` : 'Full',
              }))}
              empty="No appointment slots available on this date"
              columns={['start_time|Start', 'end_time|End', 'booked_count|Booked', 'capacity|Cap', 'fee|Fee', 'status|State']}
            />
          </>
        )}
      </Status>
    </Dialog>
  );
}
