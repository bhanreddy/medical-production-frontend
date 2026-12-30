import { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { Act, Page, Panel, Line, Field, Status, Problem, T, Tabs, Dialog, grow } from '@/workspace/ui';
import { api, useGet, useJob, money, type Row } from '@/workspace/data';
import { useShopAction } from '@/workspace/work/context';

const path = '/counter/shifts';
const rupees = (n: number) => money(Number(n) / 100);
function paise(value: string) {
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(value.trim())) throw Error('Enter rupees with up to two decimal places.');
  return Math.round(Number(value) * 100);
}
export default function Shifts() {
  const q = useGet<Row[]>(path),
    job = useJob(),
    manager = useShopAction('medical.approve');
  const [register, setRegister] = useState(''),
    [opening, setOpening] = useState(''),
    [amount, setAmount] = useState(''),
    [note, setNote] = useState('');
  const [target, select] = useState<Row>(),
    [action, choose] = useState(''),
    [direction, change] = useState('Cash in'),
    [key, setKey] = useState(randomUUID);
  const current = q.data?.find((r) => r.mine && !r.closed_at);
  function show(row: Row, kind: string) {
    job.clear();
    setAmount('');
    setNote('');
    select(row);
    choose(kind);
    setKey(randomUUID());
  }
  function save() {
    return job.run(
      async () => {
        const body =
          action === 'review'
            ? { action, note }
            : action === 'close'
              ? { action, counted: paise(amount) }
              : {
                  action,
                  key,
                  amount: paise(amount),
                  direction: direction === 'Cash in' ? 'IN' : 'OUT',
                  note,
                };
        await api.post(path + '/' + target?.id, body);
      },
      action === 'close' ? 'Shift closed' : action === 'review' ? 'Review saved' : 'Cash movement recorded',
      () => select(undefined),
    );
  }
  return (
    <Page
      title="Cashier shifts"
      actions={<Act label="Refresh shifts" kind="outline" onPress={() => q.refetch()} />}
    >
      {manager && <ReturnHolds />}
      <Status query={q}>
        {current ? (
          <Panel>
            <T bold size={20}>
              {current.register} · Open
            </T>
            <T>
              Opened {new Date(current.opened_at).toLocaleString()} · Float {rupees(current.opening)}
            </T>
            <Line>
              <Act label="Cash movement" kind="outline" onPress={() => show(current, 'move')} />
              <Act label="Close shift" onPress={() => show(current, 'close')} />
            </Line>
          </Panel>
        ) : (
          <Panel>
            <T bold>Open a register</T>
            <T muted>After your first shift, open a shift before taking payments at this store.</T>
            <Line>
              <Field
                label="Register name"
                value={register}
                onChange={setRegister}
                style={{ flexGrow: 1 }}
                maxLength={60}
              />
              <Field label="Opening float (₹)" number value={opening} onChange={setOpening} />
              <Act
                label="Open shift"
                busy={job.pending}
                disabled={!register.trim() || !opening}
                onPress={() =>
                  job.run(
                    () => api.post(path, { id: randomUUID(), register, opening: paise(opening) }),
                    'Shift opened',
                    () => setOpening(''),
                  )
                }
              />
            </Line>
          </Panel>
        )}
        {!target && <Problem error={job.error} />}
        <T bold size={18}>
          {manager ? 'Branch shifts' : 'Shift history'}
        </T>
        {q.data
          ?.filter((r) => r.id !== current?.id)
          .map((r) => (
            <Panel key={r.id}>
              <Line>
                <T bold style={grow}>
                  {r.register} · {r.full_name}
                </T>
                <T>
                  {new Date(r.opened_at).toLocaleString()} · {r.closed_at ? 'Closed' : 'Open'}
                </T>
              </Line>
              {!!r.closed_at && (
                <>
                  <Line>
                    {r.totals?.map((t: Row) => (
                      <T key={t.kind + t.tender}>
                        {t.kind} · {t.tender} {rupees(t.total)}
                      </T>
                    ))}
                  </Line>
                  <T>
                    Float {rupees(r.opening)} · Expected cash {rupees(r.expected)} · Counted{' '}
                    {rupees(r.counted)}
                  </T>
                  <Line>
                    <T bold>Variance {rupees(r.counted - r.expected)}</T>
                    {r.reviewed_at ? (
                      <T>Reviewed · {r.review_note}</T>
                    ) : (
                      r.expected !== r.counted &&
                      (manager && !r.mine ? (
                        <Act label="Review variance" onPress={() => show(r, 'review')} />
                      ) : (
                        <T>Awaiting review</T>
                      ))
                    )}
                  </Line>
                </>
              )}
            </Panel>
          ))}
      </Status>
      <Dialog
        open={!!target}
        title={
          action === 'close'
            ? 'Close ' + target?.register
            : action === 'review'
              ? 'Review variance'
              : 'Record cash movement'
        }
        close={() => select(undefined)}
      >
        {action === 'move' && <Tabs items={['Cash in', 'Cash out']} value={direction} onChange={change} />}
        {action !== 'review' && (
          <Field
            label={action === 'close' ? 'Counted cash (₹)' : 'Amount (₹)'}
            number
            value={amount}
            onChange={setAmount}
          />
        )}
        {action !== 'close' && <Field label="Reason" value={note} onChange={setNote} />}
        <Problem error={job.error} />
        <Act
          label={action === 'close' ? 'Confirm closing' : 'Save record'}
          busy={job.pending}
          onPress={save}
        />
      </Dialog>
    </Page>
  );
}

function ReturnHolds() {
  const path = '/counter/return-holds';
  const q = useGet<Row[]>(path);
  const job = useJob();
  const [id, select] = useState('');
  const [note, setNote] = useState('');
  if (q.error) return <Problem error={q.error} />;
  if (!q.data?.length) return null;
  return (
    <Panel>
      <T bold size={18}>
        Isolated returns
      </T>
      <T muted>Excluded from sellable stock. Record disposal only after it is complete.</T>
      {q.data.map((row) => (
        <Line key={row.id}>
          <T style={grow}>
            {row.invoice_number} · {row.name} · {row.batch_number} × {row.quantity} · {row.return_disposition}{' '}
            · {row.reason}
          </T>
          <Act
            label="Record disposal"
            kind="outline"
            onPress={() => {
              select(row.id);
              setNote('');
            }}
          />
          {id === row.id && (
            <>
              <Field label="Disposal record" value={note} onChange={setNote} />
              <Act
                label="Confirm disposal"
                disabled={job.pending || note.trim().length < 5}
                onPress={() =>
                  job.run(
                    async () => {
                      await api.post(path + '/' + id + '/dispose', { note });
                      await q.refetch();
                    },
                    'Disposal recorded',
                    () => select(''),
                  )
                }
              />
            </>
          )}
        </Line>
      ))}
      <Problem error={job.error} />
    </Panel>
  );
}
