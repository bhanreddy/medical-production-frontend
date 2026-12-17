import { useState } from 'react';
import { Plus } from 'lucide-react-native';
import {
  Page,
  Panel,
  T,
  Act,
  Fields,
  Line,
  Col,
  Dialog,
  Status,
  Problem,
  Badge,
  Empty,
  grow,
} from '@/workspace/ui';
import { api, useGet, useRole, useJob, type Row } from '@/workspace/data';
const initial = { name: '', description: '', scope_type: 'STORE', priority: 10, currency: 'INR' };
const priority = [
  ['Store Override', 'Store-specific prices'],
  ['Regional Book', 'Territory and zone pricing'],
  ['Org Global', 'Organization standard'],
  ['Group/Tier', 'Member discounts'],
  ['Master Default', 'Catalog base price'],
];
export default function Books() {
  const path = '/commercial/price-books',
    books = useGet<Row[]>(path),
    role = useRole(),
    job = useJob(),
    [open, show] = useState(false),
    [form, set] = useState<Row>(initial);
  return (
    <Page
      title="Price books"
      subtitle="Manage prices across stores, regions, and customer groups."
      actions={
        ['OWNER', 'SUPER_ADMIN'].includes(role || '') && (
          <Act
            label="Create Price Book"
            icon={Plus}
            onPress={() => {
              job.clear();
              set(initial);
              show(true);
            }}
          />
        )
      }
    >
      <Panel>
        <Line>
          <T bold style={grow}>
            Pricing priority
          </T>
          <Badge>Margin protection</Badge>
        </Line>
        <Line>
          {priority.map(([label, description], i) => (
            <Col style={{ flexBasis: 145, flexGrow: 1, gap: 4 }} key={label}>
              <T bold size={13}>
                {i + 1}. {label}
              </T>
              <T muted size={12}>
                {description}
              </T>
            </Col>
          ))}
        </Line>
      </Panel>
      <Status query={books}>
        {!books.data?.length ? (
          <Empty text="No price books yet." />
        ) : (
          <Line>
            {books.data.map((b) => (
              <Panel key={b.id} style={{ flexGrow: 1, flexBasis: 270 }}>
                <Line>
                  <T bold size={18} style={grow}>
                    {b.name}
                  </T>
                  <Badge tone={b.status === 'ACTIVE' ? 'success' : 'warning'}>{b.status}</Badge>
                </Line>
                <T muted>{b.description}</T>
                <T>{b.scope_type}</T>
                <Line>
                  <T style={grow}>Priority {b.priority}</T>
                  <T bold>{b.total_items || 0} items</T>
                </Line>
              </Panel>
            ))}
          </Line>
        )}
      </Status>
      <Dialog open={open} title="Create price book" close={() => show(false)}>
        <Fields
          values={form}
          set={set}
          spec={[
            ['name', 'Name'],
            ['description', 'Description', 'area'],
            ['scope_type', 'Scope', '', ['STORE', 'REGION', 'ORGANIZATION', 'CUSTOMER_GROUP']],
            ['priority', 'Priority', 'number'],
          ]}
        />
        <Problem error={job.error} />
        <Act
          label="Create"
          disabled={!form.name.trim() || !Number.isInteger(Number(form.priority))}
          busy={job.pending}
          onPress={() =>
            job.run(
              () => api.post(path, { ...form, name: form.name.trim(), priority: Number(form.priority) }),
              'Price book created',
              () => show(false),
            )
          }
        />
      </Dialog>
    </Page>
  );
}
