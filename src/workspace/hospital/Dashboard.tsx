import React, { useState } from 'react';
import { View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { Act, Page, Panel, Problem, Status, T, Line, Col, Badge, grow, useSpace } from '../ui';
import { permits } from '../work/policy';
import { useWork } from '../work/context';
import { Stats } from '../Metrics';
import { amount } from '../owner/model';
import { Facts, Jump, Records, Section, Split } from '../owner/Display';
import { useJob, type Row } from '../data';
import { BookAppointmentModal, runArriveAndQueue } from './Appointments';
import { activeQueueRows } from './queueRows';
import { HospitalScope, todayIso, useHospitalPaginated, useHospitalQuery, type HospitalScopeValue } from './shared';

export function ReceptionDashboard() {
  const [bookOpen, setBookOpen] = useState(false);
  const { active } = useWork();
  const canBook = permits(active, '/hospital/appointments');
  return (
    <Page style={{ gap: 14 }}>
      <HospitalScope
        dates
        doctorFilter
        title="Hospital Reception"
        subtitle="Daily patient flow, appointments, queues, revisits, and collections"
        action={
          canBook ? (
            <Act label="Book appointment" icon={Plus} kind="solid" onPress={() => setBookOpen(true)} />
          ) : undefined
        }
      >
        {(scope) => (
          <DashboardBody
            scope={scope}
            bookOpen={bookOpen && canBook}
            onCloseBook={() => setBookOpen(false)}
          />
        )}
      </HospitalScope>
    </Page>
  );
}

function DashboardBody({
  scope,
  bookOpen,
  onCloseBook,
}: {
  scope: HospitalScopeValue;
  bookOpen: boolean;
  onCloseBook: () => void;
}) {
  const { c } = useSpace();
  const { active } = useWork();
  const job = useJob();
  const allowed = (path: string) => permits(active, '/hospital/' + path);
  const canQueue = allowed('queue');
  const canAppointments = allowed('appointments');
  const q = useHospitalQuery('/hospital/reception/dashboard', scope.params, Boolean(scope.hospitalId), 20_000);
  const queueQ = useHospitalQuery<Row[]>(
    '/hospital/queue',
    {
      hospital_id: scope.hospitalId,
      branch_id: scope.branchId,
      ...(scope.doctorId ? { doctor_id: scope.doctorId } : {}),
      queue_date: scope.toDate || todayIso(),
    },
    Boolean(scope.hospitalId && canQueue),
    10_000,
  );
  const appointmentsQ = useHospitalPaginated(
    '/hospital/appointments',
    { ...scope.params, page: 1, limit: 10 },
    Boolean(scope.hospitalId && canAppointments),
    20_000,
  );
  const d = q.data;
  const p = d?.patient_statistics;
  const a = d?.appointment_statistics;
  const doc = d?.doctor_statistics;
  const rev = d?.revisit_statistics;
  const col = d?.collection_statistics;
  const queuePatients = activeQueueRows(queueQ.data || []);
  const appointments: Row[] = appointmentsQ.data?.data || [];
  const appointmentsTotal = appointmentsQ.data?.pagination?.total ?? appointments.length;

  return (
    <Status query={q}>
      {d && (
        <>
          <Stats
            items={[
              ['Registered today', p?.registered_in_period ?? 0, `${p?.new_patients ?? 0} new · ${p?.returning_patients ?? 0} returning`],
              ['Waiting in queue', p?.waiting_for_consultation ?? 0, `${p?.in_consultation ?? 0} in consultation`],
              ['Completed visits', p?.completed_consultations ?? 0, `${p?.total_visits ?? 0} total visits`],
              ...(allowed('collections') ? [['Net collections', amount(col?.net_collections_paise), `${amount(col?.pending_consultation_payments_paise)} pending`] as [string,string,string]] : []),
            ]}
          />
          <Split>
            {canQueue && (
              <Section
                title="Patients in queue"
                action={<Badge>{`${queuePatients.length} active`}</Badge>}
              >
                <Status query={queueQ}>
                  <Records
                    rows={queuePatients}
                    empty="No patients currently in queue"
                    columns={[
                      'token_number|Token|0.75',
                      'patient_name|Patient|1.05',
                      'doctor_name|Doctor|1',
                      'wait_display|Wait|0.6',
                      'status||0.9',
                    ]}
                  />
                </Status>
                <View style={{ marginTop: 'auto' }}>
                  <Jump path="/hospital/queue" label="Manage live queue" detail="Call next, skip, recall, or transfer tokens" />
                </View>
              </Section>
            )}
            <Section
              title="Appointments"
              action={canAppointments ? <Badge>{`${appointmentsTotal} in period`}</Badge> : undefined}
            >
              {canAppointments ? (
                <>
                  <Problem error={job.error} />
                  <Status query={appointmentsQ}>
                    <Records
                      rows={appointments}
                      empty="No appointments in selected range"
                      columns={[
                        'patient_name|Patient|0.85',
                        'doctor_name|Doctor|0.8',
                        'status||0.7',
                      ]}
                      actionsWeight={1.45}
                      inline={(r) =>
                        ['BOOKED', 'CONFIRMED'].includes(r.status) ? (
                          <Act
                            compact
                            label="Arrive & queue"
                            kind="solid"
                            busy={job.pending}
                            onPress={() => runArriveAndQueue(job, r.id)}
                          />
                        ) : (
                          <T muted size={12}>
                            —
                          </T>
                        )
                      }
                    />
                  </Status>
                </>
              ) : null}
              <T size={12} muted>
                {`${a?.upcoming_appointments ?? 0} upcoming · ${a?.confirmed_appointments ?? 0} confirmed · ${a?.arrived_patients ?? 0} arrived · ${a?.cancelled_appointments ?? 0} cancelled · ${a?.no_show_appointments ?? 0} no-show`}
              </T>
              <View style={{ marginTop: 'auto' }}>
                <Jump path="/hospital/appointments" label="Manage appointments" detail="Book, confirm, reschedule, or mark arrival" />
              </View>
            </Section>
          </Split>
          <Split>
            <Section
              title="Doctors"
              action={<Badge>{`${doc?.available_doctors ?? 0}/${doc?.total_assigned_doctors ?? 0} available`}</Badge>}
            >
              <Facts
                row={doc}
                keys={[
                  'total_assigned_doctors|Total assigned doctors',
                  'available_doctors|Available',
                  'currently_consulting_doctors|Currently consulting',
                  'doctors_on_approved_leave|On approved leave',
                ]}
              />
              <Records
                rows={doc?.doctor_wise || []}
                empty="No doctors assigned"
                columns={[
                  'doctor_name|Doctor|1.1',
                  'specialization||1.1',
                  'waiting_count|Waiting|0.65',
                  'completed_count|Completed|0.75',
                ]}
              />
            </Section>
            <Section title="Revisits">
              <Facts
                row={rev}
                keys={[
                  'today_revisits|Today revisits',
                  'tomorrow_revisits|Tomorrow revisits',
                  'upcoming_revisits|Upcoming revisits',
                  'missed_revisits|Missed revisits',
                  'completed_revisits|Completed revisits',
                ]}
              />
              <View style={{ marginTop: 'auto' }}>
                <Jump path="/hospital/revisits" label="Manage revisits" detail="Schedule, confirm, and check in returning patients" />
              </View>
            </Section>
          </Split>
          {allowed('collections') && (
            <Section title="Collections breakdown">
              <Panel style={{ backgroundColor: c.background }}>
                <Line>
                  <Col style={grow}>
                    <T size={12} muted>Cash</T>
                    <T bold>{amount(col?.cash_collections_paise)}</T>
                  </Col>
                  <Col style={grow}>
                    <T size={12} muted>UPI</T>
                    <T bold>{amount(col?.upi_collections_paise)}</T>
                  </Col>
                  <Col style={grow}>
                    <T size={12} muted>Card</T>
                    <T bold>{amount(col?.card_collections_paise)}</T>
                  </Col>
                  <Col style={grow}>
                    <T size={12} muted>Refunds</T>
                    <T bold>{amount(col?.refund_amount_paise)}</T>
                  </Col>
                </Line>
              </Panel>
              <Records
                rows={(col?.receptionist_wise_collections || []).map((r: any) => ({
                  ...r,
                  total_display: amount(r.total_paise),
                }))}
                empty="No collections recorded in period"
                columns={['name|Receptionist', 'count|Receipts', 'total_display|Collected']}
              />
              <Jump path="/hospital/collections" label="Daily collections & closing" detail="Reconcile cash drawer and review breakdowns" />
            </Section>
          )}
          <Split>
            <Jump path="/hospital/patients" label="Patient registration & search" detail="Register new patients or open visit history" />
            {canQueue && <Jump path="/hospital/queue" label="Live queue & tokens" detail="Issue tokens, call next, skip, recall, or transfer" />}
            {allowed('billing') && <Jump path="/hospital/billing" label="Consultation billing" detail="Generate invoices, record payments, and print receipts" />}
            {allowed('reports') && <Jump path="/hospital/reports" label="Hospital reports" detail="Review hospital activity and collections" />}
          </Split>
        </>
      )}
      {bookOpen && scope.hospitalId && (
        <BookAppointmentModal scope={scope} onClose={onCloseBook} />
      )}
    </Status>
  );
}
