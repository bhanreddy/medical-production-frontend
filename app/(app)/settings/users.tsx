import { Status, Page, Table, Panel, Badge } from '@/workspace/ui';
import { useGet, type Row } from '@/workspace/data';
export default function Staff() {
  const users = useGet<Row[]>('/clinics/users');
  return (
    <Page
      title="Staff & access"
      subtitle="Login accounts at this pharmacy. The owner manages roles and branch access under Employees."
    >
      <Status query={users}>
        <Panel>
          <Table
            data={users.data || []}
            empty="No staff assigned."
            columns={[
              ['Name', (r) => r.full_name || 'Unnamed staff member'],
              ['Phone', (r) => r.phone],
              ['Login type', (r) => r.role],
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
