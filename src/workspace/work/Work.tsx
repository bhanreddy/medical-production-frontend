import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { Page, Status, T } from '../ui';
import { Records, Section, Split, Jump, Facts } from '../owner/Display';
import { Edit } from '../owner/Forms';
import { select, field, human } from '../owner/model';
import { useResource } from '../owner/api';
import { hospitalReceptionNav } from '../owner/navigation';
import { useWork } from './context';
import { desks, permits } from './policy';
import { Reviews } from './Facilities';
import { PatientDesk, Beds } from './PatientDesk';
import { Jobs } from './Jobs';
import { DoctorDashboard } from './DoctorDashboard';
import { formatTime12, type Row } from '../data';

const descriptions: Record<string, string> = {
  clinical: 'Open an assigned chart, document a visit and place orders.',
  nursing: 'Record observations, medicines and handover notes.',
  beds: 'Admit, transfer or discharge a patient and check bed readiness.',
  overview: 'Check today’s receipts, returns, stock levels and pending requests.',
  team: 'Assign shifts, review attendance and decide leave requests.',
  assignments: 'Assign clinicians to a patient or end care access.',
  shop: 'Review stock counts, picking, return and discount requests.',
  pharmacy: 'Verify orders and reconcile ward or counter dispensing.',
  credentials: 'Verify registration references and review clinical privileges.',
  ledger: 'Record charges and advances and check outstanding balances.',
  diagnostics: 'Process pending tests and release reviewed reports.',
  support: 'Track ward requests, room cleaning and patient transport.',
  emergency: 'Record triage, stabilization and disposition.',
  theatre: 'Schedule procedures and document preparation, surgery and recovery.',
  icu: 'Chart observations, ventilation and escalation.',
};
export function WorkHome() {
  const { active: w } = useWork();
  if (!w) return null;
  if (w.business_type === 'HOSPITAL' && w.permissions.includes('hospital.doctor.operate')) {
    return <DoctorDashboard />;
  }
  const shortcuts =
    w.business_type === 'HOSPITAL'
      ? hospitalReceptionNav.flatMap((g) => g[1].map(([name, url]) => [name, url]))
      : [
          ['New sale', '/billing/new'],
          ['Sales & receipts', '/billing'],
          ['Inventory', '/inventory'],
          ['Purchase orders', '/purchases'],
          ['Suppliers', '/suppliers'],
          ['Shortbook', '/shortbook'],
        ];
  const tasks = Object.entries(desks).filter(([id]) => permits(w, '/work/' + id));
  const services = shortcuts.filter(([, path]) => permits(w, path));
  const personal = permits(w, '/employee');
  return (
    <Page title={w.name} subtitle={w.branch + ' · ' + w.roles.map(human).join(' · ')}>
      {!!w.pending.length && (
        <Section title="Awaiting clinical approval">
          <T>{w.pending.map(human).join(' · ')}</T>
        </Section>
      )}
      {!tasks.length && !personal && !services.length && (
        <T muted>No tasks assigned. Contact your manager to review your access.</T>
      )}
      <Split>
        {(tasks.length > 0 || personal) && (
          <Section title="My work">
            {tasks.map(([id, [label]]) => (
              <Jump key={id} path={'/work/' + id} label={label} detail={descriptions[id]} />
            ))}
            {personal && (
              <Jump path="/employee" label="My day" detail="Attendance, leave and personal records" />
            )}
          </Section>
        )}
        {services.length > 0 && (
          <Section title={w.business_type === 'HOSPITAL' ? 'Hospital services' : 'Medical store'}>
            {services.map(([name, path]) => (
              <Jump key={path} path={path} label={name} />
            ))}
          </Section>
        )}
      </Split>
    </Page>
  );
}
export function Desk() {
  const { desk } = useLocalSearchParams<{ desk: string }>();
  const w = useWork().active;
  // An outgoing staff screen can still render after the owner workspace takes over.
  if (!w || !desks[desk]) return null;
  return (
    <Page key={desk} title={desks[desk][0]} subtitle={w.name + ' · ' + w.branch}>
      {desk === 'overview' ? (
        <StoreReport />
      ) : desk === 'credentials' ? (
        <Reviews />
      ) : desk === 'team' ? (
        <Team />
      ) : desk === 'beds' ? (
        <Beds />
      ) : ['shop', 'pharmacy', 'support', 'diagnostics'].includes(desk) ? (
        <Jobs desk={desk} />
      ) : (
        <PatientDesk desk={desk} />
      )}
      {desk === 'theatre' && w.permissions.includes('clinical.acute') && <Jobs desk="theatre" />}
    </Page>
  );
}
function Team() {
  const w = useWork().active!;
  const path = (w.business_type === 'HOSPITAL' ? '/hospital/diagnostics' : '/medical/operations') + '/team';
  const q = useResource(path);
  return (
    <Status query={q}>
      <Section title="Staff on this branch">
        <Records
          rows={q.data?.staff}
          columns={['full_name', 'role']}
          inline={(r) => (
            <Edit
              drawer
              label="Assign shift"
              path={path + '/shift'}
              note={r.full_name}
              fields={[
                select(
                  'shift_id',
                  'Shift',
                  (q.data?.shifts || []).map((s: Row) => ({
                    value: s.id,
                    label: s.name + ' · ' + formatTime12(s.start_time) + ' – ' + formatTime12(s.end_time),
                  })),
                  true,
                ),
                field('effective_from', 'Start date', 'date', true),
              ]}
              body={(d) => ({ ...d, employee_id: r.id })}
            />
          )}
        />
      </Section>
      <Section title="Leave requests">
        <Records
          rows={q.data?.leave}
          columns={['full_name', 'start_date', 'end_date', 'status']}
          inline={(r) =>
            r.status === 'PENDING' && (
              <Edit
                drawer
                label="Review leave"
                path={path + '/leave'}
                note={r.full_name}
                fields={[
                  select('status', 'Decision', ['APPROVED', 'REJECTED'], true),
                  field('note', 'Review note', 'notes', true),
                ]}
                body={(d) => ({ ...d, id: r.id })}
              />
            )
          }
        />
      </Section>
      <Section title="Attendance">
        <Records
          rows={q.data?.attendance}
          columns={['attendance_date', 'full_name', 'status', 'check_in_at', 'check_out_at']}
        />
      </Section>
    </Status>
  );
}

function StoreReport() {
  const q = useResource('/medical/operations/summary', undefined, true, 30000);
  return (
    <Status query={q}>
      {q.data && (
        <>
          <Section title={'Trading day · ' + q.data.date}>
            <Facts
              row={q.data}
              keys={['receipts', 'gross_paise', 'returns_paise', 'net_paise', 'pending_requests']}
            />
          </Section>
          <Section title="Stock at 5 units or fewer or expiring within 30 days">
            <Records
              rows={q.data.alerts}
              columns={['name', 'batch_number', 'expiry_date', 'quantity_remaining']}
              empty="No low or expiring batches."
            />
          </Section>
          <Section title="Counter activity">
            <Records rows={q.data.counter} columns={['full_name', 'receipts', 'net_paise']} />
          </Section>
        </>
      )}
    </Status>
  );
}
