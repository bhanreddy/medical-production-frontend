import React, { useState } from 'react';
import { View } from 'react-native';
import { Act, Field, Line, Page, Problem, Status, T, go } from '../ui';
import { Stats } from '../Metrics';
import { isDay, notify, useDelay, type Row, useJob } from '../data';
import { Jump, Records, Section, Split } from '../owner/Display';
import { human } from '../owner/model';
import { useWork } from './context';
import { desks, permits } from './policy';
import { assignedVisits, summarizeDoctorQueue } from '../hospital/queueRows';
import { hospitalWrite, todayIso, useHospitalQuery, useQueueEvents } from '../hospital/shared';

export function DoctorDashboard() {
  const { active: w } = useWork();
  const job = useJob();
  const [date, setDate] = useState(() => todayIso());
  const [search, setSearch] = useState('');
  const delayedSearch = useDelay(search);

  const validDate = isDay(date);
  const canQueue = permits(w, '/hospital/queue');
  const canWorklist = permits(w, '/work/clinical');
  const canPersonal = permits(w, '/employee');
  const canAvailability = permits(w, '/hospital/doctors');

  useQueueEvents(w?.business_id || '', w?.branch_id || '', canQueue);

  const queueQ = useHospitalQuery<Row[]>(
    '/hospital/doctor-contract/queue',
    {
      hospital_id: w?.business_id,
      branch_id: w?.branch_id,
      queue_date: date,
    },
    Boolean(w?.business_id && validDate),
    10_000,
  );

  const worklistQ = useHospitalQuery<{ visits?: Row[] }>(
    '/hospital/clinical/worklist',
    { branch_id: w?.branch_id, q: delayedSearch || undefined },
    Boolean(w && canWorklist),
    20_000,
  );

  const [offset, page] = useState(0);
  const stays = useHospitalQuery<Row>(
    '/hospital/clinical/worklist',
    { admitted: '1', offset },
    canWorklist && !!w?.modules?.includes('inpatient'),
    20000,
  );
  if (!w) return null;
  const stats = summarizeDoctorQueue(queueQ.data || []);
  const visits = assignedVisits(worklistQ.data?.visits || []).filter((v: Row) => !v.admitted_at);
  const nextDoctorId = stats.nextWaiting?.doctor_id;

  const extraDesks = Object.entries(desks).filter(([id]) => id !== 'clinical' && permits(w, '/work/' + id));

  return (
    <Page title="Doctor dashboard" subtitle={`${w.name} · ${w.branch}`}>
      {!!w.pending.length && (
        <Section title="Awaiting clinical approval">
          <T>{w.pending.map(human).join(' · ')}</T>
        </Section>
      )}

      <Line style={{ alignItems: 'flex-end' }}>
        <Field
          label="Date"
          placeholder="YYYY-MM-DD"
          value={date}
          onChange={setDate}
          style={{ minWidth: 160 }}
        />
        {canQueue && stats.nextWaiting && nextDoctorId && (
          <Act
            label="Call next"
            kind="solid"
            busy={job.pending}
            onPress={() =>
              job.run(async () => {
                const res = await hospitalWrite('/hospital/queue/next/call', 'post', {
                  hospital_id: w.business_id,
                  branch_id: w.branch_id,
                  doctor_id: nextDoctorId,
                  queue_date: date,
                });
                notify(`Called token ${res.token_number} (${res.patient_name}).`);
              })
            }
          />
        )}
      </Line>

      {date.trim().length > 0 && !validDate && <Problem error="Enter a valid date in YYYY-MM-DD format." />}

      {canWorklist && w.modules.includes('inpatient') && (
        <Section title="Admitted patients">
          <Status query={stays}>
            <Records
              rows={stays.data?.visits || []}
              columns={['patient_code', 'full_name', 'ward', 'bed', 'admitted_at']}
              empty="No active admissions assigned to you."
              inline={(r) => (
                <Act compact label="Open chart" onPress={() => go('/work/clinical?visit=' + r.id)} />
              )}
            />
            <Line>
              {offset > 0 && <Act label="Previous" onPress={() => page(offset - 100)} />}
              {stays.data?.visits?.length === 100 && (
                <Act label="More admissions" onPress={() => page(offset + 100)} />
              )}
            </Line>
          </Status>
        </Section>
      )}
      <Stats
        items={[
          [
            'Waiting',
            queueQ.isPending ? '—' : stats.waiting,
            stats.called ? `${stats.called} called` : undefined,
          ],
          ['In consultation', queueQ.isPending ? '—' : stats.inConsultation],
          ['Completed', queueQ.isPending ? '—' : stats.completed],
          [
            canWorklist ? 'Assigned visits' : 'Skipped',
            canWorklist ? (worklistQ.isPending ? '—' : visits.length) : queueQ.isPending ? '—' : stats.skipped,
          ],
        ]}
      />

      <Problem error={job.error} />

      <Split>
        <Section title="Patient queue" action={<T size={12} muted>{`${stats.active.length} active`}</T>}>
          <Status query={queueQ}>
            <Records
              rows={stats.active}
              empty="No patients in queue"
              columns={[
                'token_number|Token|0.75',
                'patient_name|Patient|1.1',
                'wait_display|Wait|0.6',
                'status||0.9',
              ]}
              actionsWeight={2.1}
              inline={(r) => (
                <Line style={{ gap: 6 }}>
                  {r.status === 'WAITING' && canQueue && (
                    <Act
                      compact
                      label="Call"
                      kind="outline"
                      busy={job.pending}
                      onPress={() =>
                        job.run(
                          () => hospitalWrite(`/hospital/queue/${r.id}/call`, 'post'),
                          `Called ${r.token_number}.`,
                        )
                      }
                    />
                  )}
                  {['WAITING', 'CALLED'].includes(r.status) && (
                    <Act
                      compact
                      label="Start"
                      kind="solid"
                      busy={job.pending}
                      onPress={() =>
                        job.run(
                          () => hospitalWrite(`/hospital/queue/${r.id}/start`, 'post'),
                          `Started consultation for ${r.token_number}.`,
                        )
                      }
                    />
                  )}
                  {r.status === 'IN_CONSULTATION' && (
                    <Act
                      compact
                      label="Complete"
                      kind="solid"
                      busy={job.pending}
                      onPress={() =>
                        job.run(
                          () => hospitalWrite(`/hospital/queue/${r.id}/complete`, 'post'),
                          `Completed consultation for ${r.token_number}.`,
                        )
                      }
                    />
                  )}
                  {canWorklist && r.visit_id && (
                    <Act
                      compact
                      label="Chart"
                      kind="outline"
                      onPress={() => go('/work/clinical?visit=' + encodeURIComponent(String(r.visit_id)))}
                    />
                  )}
                </Line>
              )}
            />
          </Status>
          {canQueue && (
            <View style={{ marginTop: 'auto' }}>
              <Jump path="/hospital/queue" label="Queue & tokens" />
            </View>
          )}
        </Section>

        {canWorklist && (
          <Section title="Assigned visits">
            <Field label="Search patient or visit" value={search} onChange={setSearch} />
            <Status query={worklistQ}>
              <Records
                rows={visits}
                empty="No assigned visits"
                columns={[
                  'patient_code|Patient ID|1.15',
                  'full_name|Patient|1.1',
                  'visit_number|Visit #|0.95',
                  'visit_status|Status|0.9',
                ]}
                actionsWeight={1.05}
                inline={(r) => (
                  <Act
                    compact
                    label="Open"
                    kind="outline"
                    onPress={() => go('/work/clinical?visit=' + encodeURIComponent(String(r.id)))}
                  />
                )}
              />
            </Status>
            <View style={{ marginTop: 'auto' }}>
              <Jump path="/work/clinical" label="Consultations" />
            </View>
          </Section>
        )}
      </Split>

      {(extraDesks.length > 0 || canPersonal || canAvailability) && (
        <Line>
          {extraDesks.map(([id, [label]]) => (
            <View key={id} style={{ flexBasis: 220, flexGrow: 1, minWidth: 0 }}>
              <Jump path={'/work/' + id} label={label} />
            </View>
          ))}
          {canAvailability && (
            <View style={{ flexBasis: 220, flexGrow: 1, minWidth: 0 }}>
              <Jump path="/hospital/doctors" label="Doctor availability" />
            </View>
          )}
          {canPersonal && (
            <View style={{ flexBasis: 220, flexGrow: 1, minWidth: 0 }}>
              <Jump path="/employee" label="My day" />
            </View>
          )}
        </Line>
      )}
    </Page>
  );
}
