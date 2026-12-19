import { useShopAction } from '@/workspace/work/context';
import { useState } from 'react';
import { Plus, ShoppingCart } from 'lucide-react-native';
import { Page, Panel, T, Act, Table, Field, Dialog, Problem, Status, Line, go } from '@/workspace/ui';
import { useJob, useGet, date, type Row } from '@/workspace/data';
import { MedicineSearch } from '@/workspace/MedicineSearch';
import { shortbookApi } from '@/api/shortbook';
export default function Shortbook() {
  const query = useGet<Row[]>('/shortbook'),
    job = useJob(),
    owner = useShopAction('medical.inventory.manage');
  const [action, open] = useState(''),
    [medicine, set] = useState<Row>({}),
    [qty, change] = useState('10');
  function show(label: string, row: Row = {}) {
    job.clear();
    open(label);
    set(row);
    change('10');
  }
  async function save() {
    if (action === 'Add item')
      return shortbookApi.addToShortbook({
        medicine_id: medicine.id,
        quantity_needed: Number(qty),
        reason: 'manual',
      });
    if (action === 'Remove') return shortbookApi.removeFromShortbook(medicine.id);
    return shortbookApi.markOrdered(medicine.id);
  }
  return (
    <Page
      title="Shortbook"
      subtitle="Reorder queue — items flagged for purchase. Open a new purchase when you are ready to order stock."
      actions={
        <Line>
          <Act icon={Plus} label="Add item" kind="outline" onPress={() => show('Add item')} />
          <Act label="New purchase" icon={ShoppingCart} onPress={() => go('/purchases/new')} />
        </Line>
      }
    >
      <Status query={query}>
        <Panel>
          <Table
            data={query.data || []}
            empty="No open shortbook items. Add from inventory when stock runs low."
            columns={[
              ['Medicine', (r) => r.medicines?.name || r.medicine_name || r.medicine_id, 1.5],
              ['Generic', (r) => r.medicines?.generic_name || r.generic_name],
              ['Quantity needed', (r) => r.quantity_needed],
              ['Reason', (r) => r.reason],
              ['Added', (r) => date(r.created_at)],
              ...(owner
                ? [
                    [
                      'Actions',
                      (r: Row) => (
                        <Line>
                          <Act
                            compact
                            kind="outline"
                            label="Mark ordered"
                            onPress={() => show('Mark ordered', r)}
                          />
                          <Act compact kind="danger" label="Remove" onPress={() => show('Remove', r)} />
                        </Line>
                      ),
                      2,
                    ] as import('@/workspace/ui').Column<Row>,
                  ]
                : []),
            ]}
          />
        </Panel>
      </Status>
      <Dialog title={action} open={!!action} close={() => open('')}>
        {action === 'Add item' ? (
          <>
            <MedicineSearch onPick={(r) => set(r.product)} />
            <T bold>{medicine.name || 'Select a medicine'}</T>
            <Field label="Quantity needed" number value={qty} onChange={change} />
          </>
        ) : (
          <T>
            {action} for {medicine.medicines?.name || medicine.medicine_id}?
          </T>
        )}
        <Problem error={job.error} />
        <Act
          label={action}
          kind={action === 'Remove' ? 'danger' : 'solid'}
          disabled={!medicine.id || !Number.isInteger(+qty) || +qty < 1}
          busy={job.pending}
          onPress={() => job.run(save, 'Shortbook updated', () => open(''))}
        />
      </Dialog>
    </Page>
  );
}
