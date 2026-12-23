import React, { useState } from 'react';
import { Act, Dialog, Field, Line, Page, Problem, Status, T, Tabs, TimeInput, grow } from '../ui';
import { isDay, notify, useDelay, useJob, type Row } from '../data';
import { Records } from '../owner/Display';
import { HospitalScope, hospitalWrite, todayIso, useHospitalQuery, type HospitalScopeValue } from './shared';

const BUCKETS = ['Today', 'Tomorrow', 'Upcoming', 'Missed', 'Completed'] as const;

export function HospitalRevisits() {
  const [bucket, setBucket] = useState<(typeof BUCKETS)[number]>('Today');
  const [search, setSearch] = useState('');
  return (
    <Page title="Patient revisits" subtitle="Doctor-recommended follow-up dates, scheduling, reminders, and check-ins">
      <HospitalScope doctorFilter>
        {(scope) => (
          <RevisitsBody
            scope={scope}
            bucket={bucket}
            setBucket={setBucket}
            search={search}
            setSearch={setSearch}
          />
        )}
      </HospitalScope>
    </Page>
  );
}

function RevisitsBody({
  scope,
  bucket,
  setBucket,
  search,
  setSearch,
}: {
  scope: HospitalScopeValue;
  bucket: (typeof BUCKETS)[number];
  setBucket: (b: (typeof BUCKETS)[number]) => void;
  search: string;
  setSearch: (v: string) => void;
}) {
  const job = useJob();
  const qDelay = useDelay(search);
  const [schedTarget, setSchedTarget] = useState<Row | null>(null);
  const [schedDate, setSchedDate] = useState(() => todayIso());
  const [schedTime, setSchedTime] = useState('10:00');
  const [commTarget, setCommTarget] = useState<Row | null>(null);
  const [commMsg, setCommMsg] = useState('');

  const listQ = useHospitalQuery<Row[]>(`/hospital/revisits/${bucket.toLowerCase()}`, {
    ...scope.params,
    q: qDelay || undefined,
  });

  const rows = listQ.data || [];

  return (
    <>
      <Line>
        <Tabs items={[...BUCKETS]} value={bucket} onChange={(v) => setBucket(v as any)} />
      </Line>
      <Field label="Search patient by name, code, or mobile" value={search} onChange={setSearch} />
      <Status query={listQ}>
        <Records
          rows={rows}
          empty={`No ${bucket.toLowerCase()} revisits`}
          columns={[
            'patient_code|Patient ID',
            'patient_name|Patient',
            'doctor_name|Doctor',
            'recommended_date|Doctor recommended',
            'scheduled_date|Scheduled',
            'scheduled_time|Time',
            'confirmation_status|Confirmation',
            'effective_status|Status',
          ]}
          inline={(r) => (
            <Line>
              {!['COMPLETED', 'CANCELLED'].includes(r.status) && (
                <>
                  {!r.appointment_id && (
                    <Act
                      compact
                      label="Schedule"
                      kind="outline"
                      onPress={() => {
                        setSchedDate(String(r.recommended_date).slice(0, 10));
                        setSchedTime('10:00');
                        setSchedTarget(r);
                      }}
                    />
                  )}
                  <Act
                    compact
                    label="Confirm"
                    kind="outline"
                    busy={job.pending}
                    onPress={() => job.run(() => hospitalWrite(`/hospital/revisits/${r.id}/confirm`, 'post'), 'Revisit confirmed.')}
                  />
                  <Act
                    compact
                    label="Check in"
                    kind="solid"
                    busy={job.pending}
                    onPress={() =>
                      job.run(async () => {
                        const res = await hospitalWrite(`/hospital/revisits/${r.id}/check-in`, 'post');
                        if (res?.queue_entry?.token_number) {
                          notify(`Checked in with token ${res.queue_entry.token_number}.`);
                        }
                      }, 'Returning patient checked in.')
                    }
                  />
                  <Act
                    compact
                    label="Log call"
                    kind="quiet"
                    onPress={() => {
                      setCommMsg('Called patient to confirm revisit.');
                      setCommTarget(r);
                    }}
                  />
                </>
              )}
            </Line>
          )}
        />
      </Status>

      {schedTarget && (
        <Dialog open title={`Schedule revisit for ${schedTarget.patient_name}`} close={() => setSchedTarget(null)}>
          <Problem error={job.error} />
          <T muted size={12}>Doctor original recommendation: {String(schedTarget.recommended_date).slice(0, 10)}</T>
          <Field label="Scheduled date (YYYY-MM-DD)" placeholder="YYYY-MM-DD" value={schedDate} onChange={setSchedDate} />
          <TimeInput label="Scheduled time" value={schedTime} onChange={setSchedTime} />
          <Line>
            <Act label="Close" kind="outline" onPress={() => setSchedTarget(null)} />
            <Act
              label="Confirm schedule"
              kind="solid"
              busy={job.pending}
              onPress={() =>
                job.run(
                  async () => {
                    if (!isDay(schedDate)) throw Error('Enter a valid scheduled date (YYYY-MM-DD).');
                    await hospitalWrite(`/hospital/revisits/${schedTarget.id}/schedule`, 'post', {
                      scheduled_date: schedDate,
                      scheduled_time: schedTime,
                      schedule_override: true,
                      override_reason: 'Reception revisit schedule',
                    });
                    setSchedTarget(null);
                  },
                  'Revisit appointment scheduled.',
                )
              }
            />
          </Line>
        </Dialog>
      )}

      {commTarget && (
        <Dialog open title="Record patient communication" close={() => setCommTarget(null)}>
          <Problem error={job.error} />
          <Field label="Communication summary" value={commMsg} onChange={setCommMsg} />
          <Line>
            <Act label="Close" kind="outline" onPress={() => setCommTarget(null)} />
            <Act
              label="Save log"
              kind="solid"
              busy={job.pending}
              onPress={() =>
                job.run(
                  async () => {
                    await hospitalWrite(`/hospital/revisits/${commTarget.id}/communication`, 'post', {
                      channel: 'PHONE_CALL',
                      summary: commMsg,
                      confirmation_status: 'CONFIRMED',
                    });
                    setCommTarget(null);
                  },
                  'Communication logged.',
                )
              }
            />
          </Line>
        </Dialog>
      )}
    </>
  );
}
