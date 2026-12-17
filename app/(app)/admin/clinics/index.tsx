import { useState } from 'react';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';
import { Page, Status, Table, Panel, T, Line, Field, Badge, Dialog, Problem, Act, go } from '@/workspace/ui';
import { useGet, useJob, date, api, type Row } from '@/workspace/data';
import { clinicView } from '@/workspace/session';
export default function Clinics() {
  const q = useGet<Row[]>('/admin/clinics'),
    [term, filter] = useState(''),
    [target, select] = useState<Row | null>(null),
    [name, set] = useState(''),
    job = useJob();
  function open(row: Row) {
    job.clear();
    set('');
    select(row);
  }
  const action = target?.is_active ? 'Disable' : 'Enable';
  return (
    <Page
      title="Clinics"
      subtitle="Manage tenant workspaces and subscriptions"
      actions={<Act icon={Plus} label="Create clinic" onPress={() => open({})} />}
    >
      <Status query={q}>
        <Panel>
          <Field label="" placeholder="Search clinics..." value={term} onChange={filter} />
          <Table
            data={(q.data || []).filter((r) =>
              (r.name + ' ' + r.slug).toLowerCase().includes(term.trim().toLowerCase()),
            )}
            columns={[
              ['Clinic name', (r) => r.name],
              ['Slug', (r) => r.slug],
              ['Plan', (r) => r.plan || 'trial'],
              [
                'Status',
                (r) => (
                  <Badge tone={r.is_active ? 'success' : 'danger'}>
                    {r.is_active ? 'Active' : 'Disabled'}
                  </Badge>
                ),
              ],
              ['Created', (r) => date(r.created_at)],
              [
                'Actions',
                (r) => (
                  <Line>
                    <Act
                      compact
                      kind="outline"
                      label="Edit Profile"
                      onPress={() => go('/admin/clinics/' + r.id + '/profile')}
                    />
                    <Act
                      compact
                      kind="soft"
                      label="Impersonate"
                      onPress={() => {
                        clinicView(r.id, r.name);
                        router.replace('/dashboard');
                      }}
                    />
                    <Act
                      compact
                      kind={r.is_active ? 'danger' : 'outline'}
                      label={r.is_active ? 'Disable' : 'Enable'}
                      onPress={() => open(r)}
                    />
                  </Line>
                ),
                2.6,
              ],
            ]}
          />
        </Panel>
      </Status>
      <Dialog
        title={target?.id ? action + ' clinic?' : 'Create clinic'}
        open={!!target}
        close={() => select(null)}
      >
        {target?.id ? (
          <T>
            {action} access for {target.name}?
          </T>
        ) : (
          <Field label="Clinic name" value={name} onChange={set} />
        )}
        <Problem error={job.error} />
        <Act
          label={target?.id ? action : 'Create'}
          disabled={!target?.id && !name.trim()}
          busy={job.pending}
          kind={target?.is_active ? 'danger' : 'solid'}
          onPress={() =>
            job.run(
              () =>
                target?.id
                  ? api.patch('/admin/clinics/' + target.id + '/status', { is_active: !target.is_active })
                  : api.post('/admin/clinics', { name: name.trim() }),
              target?.id ? 'Access updated' : 'Clinic created',
              () => select(null),
            )
          }
        />
      </Dialog>
    </Page>
  );
}
