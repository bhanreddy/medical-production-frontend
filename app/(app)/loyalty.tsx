import { useState } from 'react';
import { Page, Panel, T, Act, Fields, Line, Dialog, Status, Problem, Table, Badge } from '@/workspace/ui';
import { api, useGet, useRole, useJob, money, type Row } from '@/workspace/data';
const initial = { customer_id: '', credits: '100', notes: 'Admin bonus credits' };
export default function Loyalty() {
  const program = useGet('/commercial/loyalty/program'),
    groups = useGet<Row[]>('/commercial/customer-groups'),
    role = useRole(),
    job = useJob(),
    [open, show] = useState(false),
    [form, set] = useState<Row>(initial);
  const items = [
    [
      'Earn rate',
      money((program.data?.earn_rate_spend_paise || 10000) / 100) +
        ' = ' +
        (program.data?.credits_per_earn_unit || 1) +
        ' point',
      'Excludes GST',
    ],
    ['Burn rate', '100 points = ₹25', '25 paise per credit point'],
    ['Max redemption', '50% bill value', 'Minimum 50 points'],
    ['Point expiry', '365 days', 'FIFO credit lifecycle'],
  ];
  return (
    <Page
      title="Loyalty & customer groups"
      subtitle="Manage loyalty points, customer groups, and redemption rules."
      actions={
        ['OWNER', 'SUPER_ADMIN'].includes(role || '') && (
          <Act
            label="Adjust Customer Credits"
            onPress={() => {
              job.clear();
              set(initial);
              show(true);
            }}
          />
        )
      }
    >
      <Status query={program}>
        <Line>
          {items.map(([title, value, detail]) => (
            <Panel key={title} style={{ flexBasis: 210, flexGrow: 1 }}>
              <T muted>{title}</T>
              <T size={18} bold>
                {value}
              </T>
              <T muted size={12}>
                {detail}
              </T>
            </Panel>
          ))}
        </Line>
      </Status>
      <Status query={groups}>
        <Panel>
          <T bold>Customer groups</T>
          <Table
            data={groups.data || []}
            columns={[
              ['Group', (g) => g.name],
              ['Code', (g) => <Badge>{g.code}</Badge>],
              ['Priority', (g) => g.priority],
              ['Discount', (g) => g.discount_pct + '%'],
            ]}
          />
        </Panel>
      </Status>
      <Dialog open={open} title="Adjust credits" close={() => show(false)}>
        <Fields
          values={form}
          set={set}
          spec={[
            ['customer_id', 'Customer ID'],
            ['credits', 'Credit adjustment'],
            ['notes', 'Reason', 'area'],
          ]}
        />
        <Problem error={job.error} />
        <Act
          label="Apply adjustment"
          busy={job.pending}
          disabled={!form.customer_id.trim() || !Number.isInteger(+form.credits) || !+form.credits}
          onPress={() =>
            job.run(
              () =>
                api.post('/commercial/loyalty/adjust', {
                  ...form,
                  customer_id: form.customer_id.trim(),
                  credits: +form.credits,
                }),
              'Credits adjusted',
              () => show(false),
            )
          }
        />
      </Dialog>
    </Page>
  );
}
