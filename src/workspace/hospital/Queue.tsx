import React, { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { fetch as nativeFetch } from 'expo/fetch';
import {useWork} from '../work/context';
import { useQueryClient } from '@tanstack/react-query';
import { getApiBaseURL } from '@/api/client';
import { Act, Badge, Dialog, Field, Line, Page, Problem, Status, T, Tabs } from '../ui';
import { notify, useJob, type Row } from '../data';
import { Records } from '../owner/Display';
import {
  HospitalScope,
  getAuthTokenSafe,
  hospitalWrite,
  todayIso,
  useHospitalQuery,
  type HospitalScopeValue,
} from './shared';
import { withWaitDisplay } from './queueRows';

export function HospitalQueue() {
  return (
    <Page title="Patient queue & tokens" subtitle="Doctor-wise live queue, token calling, skips, recalls, and transfers">
      <HospitalScope doctorFilter>
        {(scope) => <QueueBody scope={scope} />}
      </HospitalScope>
    </Page>
  );
}

function QueueBody({ scope }: { scope: HospitalScopeValue }) {
  const doctor=useWork().active?.permissions.includes('hospital.doctor.operate');
  const mine=useHospitalQuery<Row[]>('/hospital/doctor-contract/queue',{...scope.params,queue_date:todayIso()},!!doctor,10000);
  const qc = useQueryClient();
  const job = useJob();
  const [date, setDate] = useState(() => todayIso());
  const [transferTarget, setTransferTarget] = useState<Row | null>(null);
  const [transferDocId, setTransferDocId] = useState('');
  const [priorityTarget, setPriorityTarget] = useState<Row | null>(null);
  const [priorityVal, setPriorityVal] = useState('1');
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (!scope.hospitalId) return;
    const ctrl = new AbortController();
    let active = true;
    (async () => {
      try {
        const token = await getAuthTokenSafe();
        if (!token || !active) return;
        const fetcher = Platform.OS === 'web' ? fetch : nativeFetch;
        const res = await fetcher(`${getApiBaseURL()}/hospital/queue/events`, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'text/event-stream', 'x-hospital-id': scope.hospitalId,'x-branch-id':scope.branchId },
          signal: ctrl.signal,
        });
        if (!res.ok || !res.body?.getReader) return;
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        while (active && !ctrl.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          const chunk = dec.decode(value, { stream: true });
          if (chunk.includes('QUEUE_') || chunk.includes('VISIT_')) {
            void qc.invalidateQueries({ queryKey: ['hospital'] });
          }
        }
      } catch {
        // Fallback polling below handles intermittent streams
      }
    })();
    return () => {
      active = false;
      ctrl.abort();
    };
  }, [scope.hospitalId,scope.branchId,qc]);

  const q = useHospitalQuery<Row[]>(
    '/hospital/queue',
    { ...scope.params, queue_date: date },
    Boolean(scope.hospitalId),
    10_000,
  );
  const docsQ = useHospitalQuery<Row[]>('/hospital/doctors', {
    hospital_id: scope.hospitalId,
    branch_id: scope.branchId,
    date,
  });

  const rows = withWaitDisplay(q.data || []);
  const doctors: Row[] = docsQ.data || [];

  return (
    <>
      <Line style={{ alignItems: 'flex-end' }}>
        <Field label="Queue date (YYYY-MM-DD)" value={date} onChange={setDate} style={{ minWidth: 160 }} />
        {scope.doctorId && (
          <Act
            label="Call next waiting"
            kind="solid"
            busy={job.pending}
            onPress={() =>
              job.run(
                async () => {
                  const res = await hospitalWrite('/hospital/queue/next/call', 'post', {
                    hospital_id: scope.hospitalId,
                    branch_id: scope.branchId,
                    doctor_id: scope.doctorId,
                    queue_date: date,
                  });
                  notify(`Called token ${res.token_number} (${res.patient_name}).`);
                },
              )
            }
          />
        )}
      </Line>
      <Status query={q}>
        <Records
          rows={rows}
          empty="No queue tokens for selected scope and date"
          columns={[
            'token_number|Token|0.7',
            'patient_name|Patient|0.95',
            'patient_code|Patient ID|1.2',
            'doctor_name|Doctor|0.95',
            'priority||0.65',
            'wait_display|Wait|0.6',
            'status||0.85',
          ]}
          actionsWeight={2.6}
          inline={(r) => (
            <Line style={{ gap: 6 }}>
              {doctor&&mine.data?.some(entry=>entry.id===r.id)&&['WAITING','CALLED','IN_CONSULTATION'].includes(r.status)&&
                <Act compact kind="solid" busy={job.pending} label={r.status==='IN_CONSULTATION'?'Complete consultation':'Start consultation'}
                onPress={()=>job.run(()=>hospitalWrite('/hospital/queue/'+r.id+(r.status==='IN_CONSULTATION'?'/complete':'/start'),'post'),'Consultation updated.')}/>}
              {r.status === 'WAITING' && (
                <Act
                  compact
                  label="Call"
                  kind="solid"
                  busy={job.pending}
                  onPress={() => job.run(() => hospitalWrite(`/hospital/queue/${r.id}/call`, 'post'), `Called ${r.token_number}.`)}
                />
              )}
              {['WAITING', 'CALLED'].includes(r.status) && (
                <Act
                  compact
                  label="Skip"
                  kind="outline"
                  busy={job.pending}
                  onPress={() => job.run(() => hospitalWrite(`/hospital/queue/${r.id}/skip`, 'post', { reason: 'Patient not present' }), `Skipped ${r.token_number}.`)}
                />
              )}
              {r.status === 'SKIPPED' && (
                <Act
                  compact
                  label="Recall"
                  kind="solid"
                  busy={job.pending}
                  onPress={() => job.run(() => hospitalWrite(`/hospital/queue/${r.id}/recall`, 'post'), `Recalled ${r.token_number} to waiting.`)}
                />
              )}
              {['WAITING', 'CALLED', 'SKIPPED'].includes(r.status) && (
                <>
                  <Act
                    compact
                    label="Priority"
                    kind="quiet"
                    onPress={() => {
                      setPriorityTarget(r);
                      setPriorityVal(String(r.priority || 1));
                      setReason('');
                    }}
                  />
                  <Act
                    compact
                    label="Transfer"
                    kind="quiet"
                    onPress={() => {
                      setTransferTarget(r);
                      setTransferDocId('');
                      setReason('');
                    }}
                  />
                  <Act
                    compact
                    label="Cancel"
                    kind="quiet"
                    busy={job.pending}
                    onPress={() =>
                      job.run(
                        () => hospitalWrite(`/hospital/queue/${r.id}/cancel`, 'post', { reason: 'Cancelled at reception' }),
                        `Cancelled ${r.token_number}.`,
                      )
                    }
                  />
                </>
              )}
              {r.status === 'IN_CONSULTATION' && <Badge tone="primary">In consultation</Badge>}
            </Line>
          )}
        />
      </Status>

      {transferTarget && (
        <Dialog open title={`Transfer token ${transferTarget.token_number}`} close={() => setTransferTarget(null)}>
          <Problem error={job.error} />
          <Tabs
            items={doctors.filter((d) => d.doctor_id !== transferTarget.doctor_id).map((d) => d.name)}
            value={doctors.find((d) => d.doctor_id === transferDocId)?.name || ''}
            onChange={(name) => {
              const found = doctors.find((d) => d.name === name);
              if (found) setTransferDocId(found.doctor_id);
            }}
          />
          <Field label="Transfer reason *" value={reason} onChange={setReason} />
          <Line>
            <Act label="Close" kind="outline" onPress={() => setTransferTarget(null)} />
            <Act
              label="Transfer patient"
              kind="solid"
              busy={job.pending}
              onPress={() =>
                job.run(
                  async () => {
                    if (!transferDocId) throw Error('Select target doctor.');
                    await hospitalWrite(`/hospital/queue/${transferTarget.id}/transfer`, 'post', {
                      target_doctor_id: transferDocId,
                      reason,
                    });
                    setTransferTarget(null);
                  },
                  'Patient transferred to new doctor queue.',
                )
              }
            />
          </Line>
        </Dialog>
      )}

      {priorityTarget && (
        <Dialog open title={`Adjust priority: ${priorityTarget.token_number}`} close={() => setPriorityTarget(null)}>
          <Problem error={job.error} />
          <Field label="Priority (0-10)" value={priorityVal} onChange={setPriorityVal} />
          <Field label="Audit reason *" value={reason} onChange={setReason} />
          <Line>
            <Act label="Close" kind="outline" onPress={() => setPriorityTarget(null)} />
            <Act
              label="Update priority"
              kind="solid"
              busy={job.pending}
              onPress={() =>
                job.run(
                  async () => {
                    await hospitalWrite(`/hospital/queue/${priorityTarget.id}/priority`, 'post', {
                      priority: Number(priorityVal),
                      reason,
                    });
                    setPriorityTarget(null);
                  },
                  'Queue priority updated.',
                )
              }
            />
          </Line>
        </Dialog>
      )}
    </>
  );
}
