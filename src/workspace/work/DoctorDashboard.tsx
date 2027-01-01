import React, { useState } from 'react';
import { View } from 'react-native';
import { Act, Badge, Col, Field, Line, Page, Problem, Status, T, go, useSpace } from '../ui';
import { Stats } from '../Metrics';
import { isDay, notify, useDelay, type Row, useJob } from '../data';
import { Jump, Records, Section, Split } from '../owner/Display';
import { human } from '../owner/model';
import { useWork } from './context';
import { desks, permits } from './policy';
import { assignedVisits, summarizeDoctorQueue } from '../hospital/queueRows';
import { hospitalWrite, todayIso, useHospitalQuery, useQueueEvents } from '../hospital/shared';

export function DoctorDashboard() {
  const { small } = useSpace();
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
  const inpatientEnabled = !!w?.modules?.includes('inpatient');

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
    canWorklist && inpatientEnabled,
    20000,
  );
  if (!w) return null;

  const stats = summarizeDoctorQueue(queueQ.data || []);
  const visits = assignedVisits(worklistQ.data?.visits || []).filter((v: Row) => !v.admitted_at);
  const admittedVisits: Row[] = stays.data?.visits || [];
  const nextDoctorId = stats.nextWaiting?.doctor_id;
  const actionablePending = w.pending.filter((k) => k !== 'clinical.acute' || w.modules.includes('acute'));
  const extraDesks = Object.entries(desks).filter(([id]) => id !== 'clinical' && permits(w, '/work/' + id));

  return (
    <Page
      title="Doctor dashboard"
      subtitle={`${w.name} · ${w.branch}`}
      style={{ gap: 14 }}
      actions={
        <Line style={{ alignItems: 'center', gap: 10 }}>
          <Field
            label=""
            accessibilityLabel="Queue date"
            placeholder="YYYY-MM-DD"
            value={date}
            onChange={setDate}
            style={{ width: 152 }}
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
      }
    >
      {date.trim().length > 0 && !validDate && <Problem error="Enter a valid date in YYYY-MM-DD format." />}
      <Problem error={job.error} />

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

      <Split>
        <Section
          title="Patient queue"
          action={<Badge>{`${stats.active.length} active`}</Badge>}
        >
          <Status query={queueQ}>
            <Records
              rows={stats.active}
              empty="No patients waiting for consultation"
              columns={[
                [
                  'Token',
                  (r) => (
                    <Col style={{ gap: 1 }}>
                      <T bold size={13}>
                        {r.token_number}
                      </T>
                      <T muted size={11}>
                        {r.wait_display}
                      </T>
                    </Col>
                  ),
                  0.7,
                ],
                'patient_name|Patient|0.95',
                'status||0.75',
              ]}
              actionsWeight={1.8}
              inline={(r) => (
                <Line style={{ gap: 6, flexWrap: small ? 'wrap' : 'nowrap' }}>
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
          <Section
            title="Assigned visits"
            action={<Badge>{`${visits.length} open`}</Badge>}
          >
            <Field
              label=""
              accessibilityLabel="Search patient or visit"
              placeholder="Search patient, ID, or visit #"
              value={search}
              onChange={setSearch}
            />
            <Status query={worklistQ}>
              <Records
                rows={visits}
                empty="No assigned visits"
                columns={[
                  [
                    'Patient',
                    (r) => (
                      <Col style={{ gap: 1 }}>
                        <T bold size={13}>
                          {r.full_name}
                        </T>
                        <T muted size={11}>
                          {`${r.patient_code} · ${r.visit_number}`}
                        </T>
                      </Col>
                    ),
                    1.2,
                  ],
                  'visit_status|Status|0.75',
                ]}
                actionsWeight={0.85}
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

      {canWorklist && inpatientEnabled && (
        <Section
          title="Admitted patients"
          action={<Badge>{`${admittedVisits.length} active`}</Badge>}
        >
          {stays.isPending || stays.isError || admittedVisits.length > 0 ? (
            <Status query={stays}>
              <Records
                rows={admittedVisits}
                columns={['patient_code', 'full_name', 'ward', 'bed', 'admitted_at']}
                empty="No active admissions assigned to you."
                inline={(r) => (
                  <Act compact label="Open chart" onPress={() => go('/work/clinical?visit=' + r.id)} />
                )}
              />
              <Line>
                {offset > 0 && <Act label="Previous" onPress={() => page(offset - 100)} />}
                {admittedVisits.length === 100 && (
                  <Act label="More admissions" onPress={() => page(offset + 100)} />
                )}
              </Line>
            </Status>
          ) : (
            <T muted size={13}>
              No active admissions assigned to you.
            </T>
          )}
        </Section>
      )}

      {!!actionablePending.length && (
        <Section title="Awaiting clinical approval">
          <T size={13} muted>
            {actionablePending.map(human).join(' · ')}
          </T>
        </Section>
      )}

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
