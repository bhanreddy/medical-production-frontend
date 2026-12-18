import React, { useState } from 'react';
import { Plus } from 'lucide-react-native';
import { Act, Dialog, Field, Line, Page, Pager, Problem, Status, T, Tabs, grow } from '../ui';
import { useJob, type Row } from '../data';
import { Records } from '../owner/Display';
import {
  HospitalScope,
  hospitalWrite,
  useHospitalPaginated,
  useHospitalQuery,
  type HospitalScopeValue,
} from './shared';

export function HospitalVisits() {
  const [page, setPage] = useState(1);
  return (
    <Page title="Patient visits" subtitle="Walk-ins, scheduled check-ins, doctor assignment, and visit status">
      <HospitalScope dates doctorFilter>
        {(scope) => <VisitsBody scope={scope} page={page} setPage={setPage} />}
      </HospitalScope>
    </Page>
  );
}

function VisitsBody({
  scope,
  page,
  setPage,
}: {
  scope: HospitalScopeValue;
  page: number;
  setPage: (p: number) => void;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<Row | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const job = useJob();

  const listQuery = useHospitalPaginated('/hospital/visits', { ...scope.params, page, limit: 20 });
  const rows: Row[] = listQuery.data?.data || [];
  const pagination = listQuery.data?.pagination;

  return (
    <>
      <Line>
        <Act label="New visit / Walk-in" icon={Plus} kind="solid" onPress={() => setCreateOpen(true)} />
      </Line>
      <Status query={listQuery}>
        <Records
          rows={rows}
          empty="No visits in this period"
          columns={[
            'visit_number|Visit #',
            'visit_date|Date',
            'patient_name|Patient',
            'patient_code|Patient ID',
            'doctor_name|Doctor',
            'visit_type|Type',
            'token_number|Token',
            'visit_status|Status',
          ]}
          inline={(r) => (
            <Line>
              {!r.queue_id && !['COMPLETED', 'CANCELLED'].includes(r.visit_status) && r.doctor_id && (
                <Act
                  compact
                  label="Generate token"
                  kind="outline"
                  busy={job.pending}
                  onPress={() =>
                    job.run(
                      () => hospitalWrite('/hospital/queue/tokens', 'post', { visit_id: r.id, doctor_id: r.doctor_id }),
                      'Token added to doctor queue.',
                    )
                  }
                />
              )}
              {!['COMPLETED', 'CANCELLED'].includes(r.visit_status) && (
                <Act compact label="Cancel" kind="quiet" onPress={() => setCancelTarget(r)} />
              )}
            </Line>
          )}
        />
        {pagination && (
          <Pager page={pagination.page} pages={pagination.totalPages} setPage={setPage} />
        )}
      </Status>

      {createOpen && <CreateVisitModal scope={scope} onClose={() => setCreateOpen(false)} />}

      {cancelTarget && (
        <Dialog open title={`Cancel visit ${cancelTarget.visit_number}`} close={() => setCancelTarget(null)}>
          <Problem error={job.error} />
          <Field label="Cancellation reason *" value={cancelReason} onChange={setCancelReason} />
          <Line>
            <Act label="Close" kind="outline" onPress={() => setCancelTarget(null)} />
            <Act
              label="Confirm cancel"
              kind="solid"
              busy={job.pending}
              onPress={() =>
                job.run(
                  async () => {
                    await hospitalWrite(`/hospital/visits/${cancelTarget.id}/cancel`, 'post', {
                      reason: cancelReason,
                    });
                    setCancelReason('');
                    setCancelTarget(null);
                  },
                  'Visit cancelled.',
                )
              }
            />
          </Line>
        </Dialog>
      )}
    </>
  );
}

function CreateVisitModal({ scope, onClose }: { scope: HospitalScopeValue; onClose: () => void }) {
  const job = useJob();
  const [patientQuery, setPatientQuery] = useState('');
  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [visitType, setVisitType] = useState<'WALK_IN' | 'NEW_CONSULTATION' | 'FOLLOW_UP'>('WALK_IN');
  const [note, setNote] = useState('');
  const [enqueue, setEnqueue] = useState(true);

  const patSearch = useHospitalPaginated(
    '/hospital/patients/search',
    { hospital_id: scope.hospitalId, q: patientQuery || undefined, limit: 10 },
    true,
  );
  const docsQuery = useHospitalQuery<Row[]>('/hospital/doctors', {
    hospital_id: scope.hospitalId,
    branch_id: scope.branchId,
  });

  const patients: Row[] = patSearch.data?.data || [];
  const doctors: Row[] = docsQuery.data || [];

  return (
    <Dialog open title="Create patient visit" close={onClose}>
      <Problem error={job.error} />
      <Field label="Search patient" value={patientQuery} onChange={setPatientQuery} />
      {patients.length > 0 && (
        <Tabs
          items={patients.slice(0, 6).map((p) => `${p.full_name} (${p.patient_code})`)}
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
      {doctors.length > 0 && (
        <>
          <T bold size={13}>Assign doctor</T>
          <Tabs
            items={doctors.map((d) => d.name)}
            value={doctors.find((d) => d.doctor_id === doctorId)?.name || ''}
            onChange={(name) => {
              const d = doctors.find((item) => item.name === name);
              if (d) setDoctorId(d.doctor_id);
            }}
          />
        </>
      )}
      <Tabs items={['WALK_IN', 'NEW_CONSULTATION', 'FOLLOW_UP']} value={visitType} onChange={(v) => setVisitType(v as any)} />
      <Field label="Administrative note" value={note} onChange={setNote} />
      <Line>
        <Act
          label={enqueue ? 'Auto-generate queue token ✓' : 'Do not queue yet'}
          kind={enqueue ? 'solid' : 'outline'}
          onPress={() => setEnqueue(!enqueue)}
        />
      </Line>
      <Line>
        <Act label="Cancel" kind="outline" onPress={onClose} />
        <Act
          label="Create visit"
          kind="solid"
          busy={job.pending}
          onPress={() =>
            job.run(
              async () => {
                if (!patientId) throw Error('Select a patient first.');
                await hospitalWrite('/hospital/visits', 'post', {
                  hospital_id: scope.hospitalId,
                  branch_id: scope.branchId,
                  patient_id: patientId,
                  doctor_id: doctorId || null,
                  visit_type: visitType,
                  chief_administrative_note: note || null,
                  enqueue: enqueue && Boolean(doctorId),
                });
                onClose();
              },
              'Patient visit created.',
            )
          }
        />
      </Line>
    </Dialog>
  );
}
