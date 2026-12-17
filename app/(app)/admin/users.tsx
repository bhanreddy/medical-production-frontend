import { useState } from 'react';
import { Page, Status, Table, Field, Panel, Badge } from '@/workspace/ui';
import { date, useGet, type Row } from '@/workspace/data';
export default function Registry() {
  const q = useGet<Row[]>('/admin/users'),
    [term, set] = useState('');
  return (
    <Page title="Global Registry" subtitle="View all platform users across all tenants">
      <Status query={q}>
        <Panel>
          <Field label="" placeholder="Search names, phone numbers..." value={term} onChange={set} />
          <Table
            data={(q.data || []).filter((r) =>
              [r.full_name, r.phone].join(' ').toLowerCase().includes(term.trim().toLowerCase()),
            )}
            columns={[
              ['Full Name', (r) => r.full_name],
              ['Phone', (r) => r.phone],
              ['Clinic', (r) => r.clinics?.name || 'Super Admin'],
              ['Role', (r) => <Badge>{r.role}</Badge>],
              ['Created', (r) => date(r.created_at)],
            ]}
          />
        </Panel>
      </Status>
    </Page>
  );
}
