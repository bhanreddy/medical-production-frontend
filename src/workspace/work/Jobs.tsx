import { VisitPharmacy } from './VisitPharmacy';
import React, { useState } from 'react';
import { Tabs, Status, Line, T, Field } from '../ui';
import { Edit } from '../owner/Forms';
import { Records, Section, Facts } from '../owner/Display';
import { field, human, select } from '../owner/model';
import { useResource } from '../owner/api';
import { useWork } from './context';
import { useDelay, type Row } from '../data';

const menu: Record<string, Record<string, string[]>> = {
  shop: {
    PICK: ['medical.team', 'medical.tasks'],
    COUNT: ['medical.stock.count', 'medical.inventory.manage'],
    RETURN: ['medical.returns.request', 'medical.approve'],
    DISCOUNT: ['medical.pos.operate', 'medical.approve'],
  },
  pharmacy: { PRESCRIPTION: ['medical.dispense'] },
  diagnostics: {
    LAB: ['hospital.lab', 'hospital.lab.collect', 'clinical.lab.sign'],
    IMAGING: ['hospital.imaging', 'clinical.imaging.sign'],
  },
  support: {
    WARD: ['hospital.team', 'hospital.tasks'],
    TRANSPORT: ['hospital.tasks', 'hospital.transport'],
    CLEAN: ['hospital.team', 'hospital.clean'],
  },
  theatre: { THEATRE: ['clinical.acute'] },
};
const instructions: Record<string, string> = {
  RETURN: 'Invoice number, items, quantity and reason',
  COUNT: 'Medicine, batch, shelf and counted quantity',
  DISCOUNT: 'Invoice, requested reduction and reason',
  PICK: 'Order number, product and quantity',
  CLEAN: 'Ward and room',
  TRANSPORT: 'Pickup and destination',
  WARD: 'Location and task',
};
export function Jobs({ desk }: { desk: string }) {
  const w = useWork().active!;
  const options = Object.keys(menu[desk]).filter((k) => menu[desk][k].some((p) => w.permissions.includes(p)));
  const [tab, choose] = useState('');
  const kind = options.includes(tab) ? tab : options[0];
  const path = (w.business_type === 'MEDICAL' ? '/medical/operations' : '/hospital/diagnostics') + '/jobs';
  const q = useResource<Row[]>(path, { kind }, !!kind, 20000);
  if (!kind) return null;
  const canCreate = !!instructions[kind] && w.permissions.includes(menu[desk][kind][0]);
  return (
    <>
      {desk === 'pharmacy' && <VisitPharmacy key={w.branch_id} />}
      {options.length > 1 && <Tabs items={options} value={kind} onChange={choose} />}
      <Section
        title={desk === 'pharmacy' ? 'Other prescription requests' : human(kind) + ' requests'}
        action={
          canCreate ? (
            <Edit
              key={kind}
              drawer
              label={'New ' + human(kind).toLowerCase()}
              kind="solid"
              path={path}
              fields={[field('title', instructions[kind], 'notes', true)]}
              body={(d) => ({ ...d, kind })}
            />
          ) : undefined
        }
      >
        <Status query={q}>
          <Records
            key={kind}
            drawer
            rows={q.data}
            empty="No requests at this branch."
            columns={[
              ...(desk === 'shop' || desk === 'support' ? [] : ['patient_code', 'full_name']),
              'title|Request',
              'status',
              'created_at',
            ]}
            details={(r) => (
              <>
                <Facts row={r} keys={['title', 'patient_code', 'full_name', 'status', 'created_at']} />
                <Facts row={r.details} keys={Object.keys(r.details)} />
                {r.action && (
                  <Line>
                    {kind === 'PRESCRIPTION' ? (
                      <Supply key={r.id + r.status} row={r} path={path + '/' + r.id} />
                    ) : (
                      <Edit
                        drawer
                        label={human(r.action)}
                        kind="solid"
                        path={path + '/' + r.id}
                        note={r.title}
                        fields={[
                          field(
                            'note',
                            r.action === 'RESULT' ? 'Result and specimen reference' : 'Action notes',
                            'notes',
                            true,
                          ),
                        ]}
                        body={(d) => ({ ...d, action: r.action })}
                      />
                    )}
                    {kind !== 'CLEAN' && (
                      <Edit
                        drawer
                        danger
                        label="Reject"
                        path={path + '/' + r.id}
                        fields={[field('note', 'Reason', 'notes', true)]}
                        body={(d) => ({ ...d, action: 'REJECTED' })}
                      />
                    )}
                  </Line>
                )}
              </>
            )}
          />
        </Status>
      </Section>
    </>
  );
}

function Supply({ row, path }: { row: Row; path: string }) {
  const [search, setSearch] = useState('');
  const q = useResource(path + '/supply', { q: useDelay(search.trim()) });
  const verify = row.action === 'VERIFIED';
  const ward = !!q.data?.batches;
  const options: Row[] = q.data?.products || q.data?.batches || q.data?.lines || [];
  return (
    <Section title={verify ? 'Check prescription' : ward ? 'Issue to ward' : 'Match outpatient receipt'}>
      {!ward && (
        <Field
          label={verify ? 'Find the prescribed medicine' : 'Exact invoice number'}
          value={search}
          onChange={setSearch}
        />
      )}
      <Status query={q}>
        <T>
          {row.full_name} · {row.patient_code} · {row.details.remaining} remaining
        </T>
        {!options.length ? (
          <T muted>
            {verify
              ? 'No matching medicines.'
              : ward
                ? 'No available batches.'
                : 'Enter a receipt with an unused line for this medicine.'}
          </T>
        ) : (
          <Edit
            key={JSON.stringify(options)}
            drawer
            label={verify ? 'Verify prescription' : 'Record dispensing'}
            kind="solid"
            path={path}
            note={row.title + ' · ' + row.full_name}
            fields={[
              select(
                verify ? 'medicine_id' : ward ? 'batch_id' : 'sale_item_id',
                verify ? 'Medicine' : ward ? 'Stock batch' : 'Sale line',
                options.map((r) => ({
                  value: r.id,
                  label: verify
                    ? r.name
                    : ward
                      ? r.batch_number +
                        ' · expires ' +
                        String(r.expiry_date).slice(0, 10) +
                        ' · ' +
                        r.quantity_remaining +
                        ' available'
                      : r.invoice_number + ' · ' + r.quantity + ' sold',
                })),
                true,
              ),
              ...(!verify
                ? [field('quantity', 'Quantity', 'number', true, { min: 1, max: row.details.remaining })]
                : []),
              field('note', 'Verification and supply notes', 'notes', true),
            ]}
            body={(d) => ({ ...d, action: row.action, expected_remaining: row.details.remaining })}
          />
        )}
      </Status>
    </Section>
  );
}
