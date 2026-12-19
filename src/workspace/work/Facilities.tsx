import React from 'react';
import { Page, Status, T } from '../ui';
import { Edit } from '../owner/Forms';
import { Records, Section, Facts } from '../owner/Display';
import { multi, select, reason } from '../owner/model';
import { useResource } from '../owner/api';
import type { Row } from '../data';
import { useWork } from './context';
import type { Access } from './policy';

export function Facilities() {
  const q = useResource<Access>('/auth/access');
  const credentials = useResource<Row[]>('/owner/credentials');
  const audit = useResource<Row[]>('/owner/access-history', undefined, true, 30000);
  const places = q.data?.workplaces || [];
  const stores = places
    .filter((w) => w.business_type === 'MEDICAL')
    .map((w) => ({ value: w.branch_id, label: w.name + ' · ' + w.branch }));
  return (
    <Page title="Facilities & audit" subtitle="Choose which services each hospital branch can use.">
      <Section title="Hospital services">
        <Status query={q}>
          <Records
            rows={places.filter((w) => w.business_type === 'HOSPITAL').map((w) => ({ ...w, id: w.branch_id }))}
            columns={['name|Hospital', 'branch', 'modules']}
            empty="Create an active hospital branch to configure services."
            inline={(w) => (
              <Edit
                path="/owner/facilities"
                method="put"
                initial={w}
                label="Configure"
                note={w.name + ' · ' + w.branch}
                fields={[
                  multi('modules', 'Enabled services', ['outpatient', 'inpatient', 'acute']),
                  select('pharmacy_branch_id', 'Linked store', stores, false, { nullable: true }),
                ]}
                body={(d) => ({ ...d, branch_id: w.branch_id })}
              />
            )}
          />
        </Status>
      </Section>
      <Section title="Clinical credentials">
        <T muted>Submit registrations from Employees → Access. Assign a separate Clinical Lead to review them.</T>
        <Status query={credentials}>
          <Records
            rows={credentials.data}
            columns={['full_name', 'privilege', 'registration', 'status', 'expires_on']}
          />
        </Status>
      </Section>
      <Section title="Recent access and approvals">
        <Status query={audit}>
          <Records
            rows={audit.data}
            columns={['occurred_at', 'action', 'actor', 'subject']}
            details={(r) => <Facts row={r} keys={['actor', 'branch_id', 'subject', 'reason']} />}
          />
        </Status>
      </Section>
    </Page>
  );
}
export function Reviews() {
  const q = useResource<Row[]>('/employee/credentials');
  const hospital = useWork().active?.business_type === 'HOSPITAL';
  const log = useResource<Row[]>('/employee/emergency-access', undefined, hospital, 30000);
  return (
    <>
      {hospital && (
        <Section title="Emergency chart access">
          <Status query={log}>
            <Records
              rows={log.data}
              columns={['full_name', 'patient_code', 'reason', 'expires_at']}
              empty="No emergency access recorded."
            />
          </Status>
        </Section>
      )}
      <Status query={q}>
        <Records
          rows={q.data}
          columns={['full_name', 'privilege', 'registration', 'expires_on', 'status']}
          details={(r) => (
            <>
              <Facts row={r} keys={['full_name', 'privilege', 'registration', 'expires_on', 'status']} />
              {['APPROVED', 'PENDING'].includes(r.status) && (
                <Edit
                  label="Record decision"
                  path={'/employee/credentials/' + r.id + '/review'}
                  fields={[
                    select(
                      'status',
                      'Decision',
                      r.status === 'PENDING' ? ['APPROVED', 'REJECTED'] : ['REVOKED'],
                      true,
                    ),
                    reason,
                  ]}
                />
              )}
            </>
          )}
        />
      </Status>
    </>
  );
}
