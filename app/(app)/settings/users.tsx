import { Status, Page, Table, Panel, Badge } from '@/workspace/ui';
import { useGet, type Row } from '@/workspace/data';
export default function Staff() {
  const users = useGet<Row[]>('/clinics/users');
  return (
    <Page title="Staff & access" subtitle="People assigned to your pharmacy and their current access.">
      <Status query={users}>
        <Panel>
          <Table
            data={users.data || []}
            empty="No staff assigned."
            columns={[
              ['Name', (r) => r.full_name || 'Unnamed staff member'],
              ['Phone', (r) => r.phone],
              ['Role', (r) => r.role],
              [
                'Status',
                (r) => (
                  <Badge tone={r.is_active === false ? 'warning' : 'success'}>
                    {r.is_active === false ? 'Inactive' : 'Active'}
                  </Badge>
                ),
              ],
            ]}
          />
        </Panel>
      </Status>
    </Page>
  );
}
