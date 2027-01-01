import React, { useState } from 'react';
import { Check, X } from 'lucide-react-native';
import { Act, Line, Page, Problem, Status, T, useSpace } from '../ui';
import { Edit } from '../owner/Forms';
import { Records, Section, Facts } from '../owner/Display';
import { field, human, multi, select } from '../owner/model';
import { useResource, write } from '../owner/api';
import { date, useJob, type Row } from '../data';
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
  const { c } = useSpace();
  const q = useResource<Row[]>('/employee/credentials');
  const hospital = useWork().active?.business_type === 'HOSPITAL';
  const log = useResource<Row[]>('/employee/emergency-access', undefined, hospital, 30000);
  const job = useJob();
  const [busyId, setBusyId] = useState('');

  function approveCredential(r: Row) {
    setBusyId(r.id);
    void job
      .run(
        () =>
          write('/employee/credentials/' + r.id + '/review', 'post', {
            status: 'APPROVED',
            reason: 'Verified by clinical lead',
          }),
        `Approved ${human(r.privilege)} for ${r.full_name}.`,
      )
      .finally(() => setBusyId(''));
  }

  function renderDecision(
    r: Row,
    opts: {
      status: 'REJECTED' | 'REVOKED';
      label: string;
      title: string;
      submit: string;
      reasonLabel: string;
      kind: 'danger' | 'outline';
      only?: boolean;
      verb: string;
    },
  ) {
    return (
      <Edit
        drawer
        compact
        only={opts.only}
        danger
        icon={X}
        kind={opts.kind}
        label={opts.label}
        title={opts.title}
        submit={opts.submit}
        path={'/employee/credentials/' + r.id + '/review'}
        note={`${human(r.privilege)} · Reg: ${r.registration} · Expires ${date(r.expires_on)}`}
        fields={[field('reason', opts.reasonLabel, 'notes', true, { min: 3, max: 300 })]}
        body={(d) => ({ ...d, status: opts.status })}
        message={() => `${opts.verb} ${human(r.privilege)} for ${r.full_name}.`}
      />
    );
  }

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
      <Problem error={job.error} />
      <Status query={q}>
        <Records
          rows={q.data}
          actionsWeight={1.1}
          columns={['full_name', 'privilege', 'registration', 'expires_on', 'status']}
          inline={(r) => {
            if (r.status === 'PENDING') {
              return (
                <Line style={{ gap: 8 }}>
                  <Act
                    compact
                    only
                    icon={Check}
                    kind="solid"
                    label={`Approve ${human(r.privilege)} for ${r.full_name}`}
                    busy={job.pending && busyId === r.id}
                    disabled={job.pending}
                    style={{ backgroundColor: c.success, borderColor: c.success }}
                    onPress={() => approveCredential(r)}
                  />
                  {renderDecision(r, {
                    status: 'REJECTED',
                    label: `Reject ${human(r.privilege)} for ${r.full_name}`,
                    title: `Reject · ${r.full_name}`,
                    submit: 'Reject credential',
                    reasonLabel: 'Reason for rejection',
                    kind: 'danger',
                    only: true,
                    verb: 'Rejected',
                  })}
                </Line>
              );
            }
            if (r.status === 'APPROVED') {
              return renderDecision(r, {
                status: 'REVOKED',
                label: 'Revoke',
                title: `Revoke · ${r.full_name}`,
                submit: 'Revoke credential',
                reasonLabel: 'Reason for revocation',
                kind: 'outline',
                verb: 'Revoked',
              });
            }
            return (
              <T muted size={12}>
                —
              </T>
            );
          }}
        />
      </Status>
    </>
  );
}
