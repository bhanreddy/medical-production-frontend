import { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { useShopAction } from '@/workspace/work/context';
import { Page, Panel, Line, T, Act, Field, Status, Problem, Dialog } from '@/workspace/ui';
import { api, read, useGet, useJob, type Row } from '@/workspace/data';
import { csv } from '@/workspace/files';

const fields = [
  'supplied_at',
  'patient_name',
  'medicine',
  'quantity',
  'unit',
  'batch_number',
  'prescriber',
  'registration',
  'prescriber_address',
  'prescription_number',
  'invoice_number',
  'pharmacist',
  'pharmacist_id',
  'corrections',
  'event_id',
];
export default function Register() {
  const today = new Date(Date.now() + 19800000).toISOString().slice(0, 10);
  const [from, start] = useState(today.slice(0, 8) + '01'),
    [to, end] = useState(today),
    [page, setPage] = useState(1);
  const [entry, select] = useState<Row>(),
    [note, setNote] = useState('');
  const pharmacist = useShopAction('medical.dispense'),
    job = useJob();
  const result = useGet('/counter/h1', { from, to, page });
  const rows: Row[] = result.data?.rows || [];
  function download() {
    return job.run(async () => {
      const all = [fields];
      for (let index = 1; ; index++) {
        const data = await read('/counter/h1', { from, to, page: index });
        for (const row of data.rows) all.push(fields.map((key) => row[key] ?? ''));
        if (!data.more) break;
      }
      await csv('Schedule-H1-' + from + '-' + to, all);
    });
  }
  return (
    <Page title="Schedule H1 register" subtitle="Recorded supplies · India time">
      <Line>
        <Field
          label="From"
          placeholder="YYYY-MM-DD"
          value={from}
          onChange={(v) => {
            start(v);
            setPage(1);
          }}
        />
        <Field
          label="Through"
          placeholder="YYYY-MM-DD"
          value={to}
          onChange={(v) => {
            end(v);
            setPage(1);
          }}
        />
        <Act label="Export register" disabled={!rows.length} busy={job.pending} onPress={download} />
      </Line>
      {!entry && <Problem error={job.error} />}
      <Status query={result}>
        {!rows.length && <T muted>No supplies recorded for this period.</T>}
        {rows.map((r) => (
          <Panel key={r.event_id}>
            <Line>
              <T bold>
                {r.patient_name} · {r.medicine}
              </T>
              <T bold>
                {r.quantity} {r.unit} · Batch {r.batch_number}
              </T>
            </Line>
            <T>
              {r.prescriber} · {r.registration} · {r.prescriber_address}
            </T>
            <T muted>
              {new Date(r.supplied_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} ·{' '}
              {r.invoice_number || 'Ward'} · Rx {r.prescription_number} · {r.pharmacist}
            </T>
            {!!r.corrections && <T>{r.corrections}</T>}
            {pharmacist && (
              <Line>
                <Act
                  compact
                  kind="outline"
                  label="Add correction"
                  onPress={() => {
                    job.clear();
                    select({ ...r, id: randomUUID() });
                    setNote('');
                  }}
                />
              </Line>
            )}
          </Panel>
        ))}
        <Line>
          <Act label="Previous" disabled={page === 1} onPress={() => setPage(page - 1)} />
          <T>Page {page}</T>
          <Act label="Next" disabled={!result.data?.more} onPress={() => setPage(page + 1)} />
        </Line>
      </Status>
      <Dialog open={!!entry} title="Append correction" close={() => select(undefined)}>
        <Field label="Correction and reason" multiline value={note} onChange={setNote} />
        <Problem error={job.error} />
        <Act
          label="Save correction"
          disabled={note.trim().length < 5}
          busy={job.pending}
          onPress={() =>
            job.run(
              () =>
                api.post('/counter/h1/corrections', {
                  id: entry?.id,
                  event: entry?.event_id,
                  explanation: note,
                }),
              'Correction saved',
              () => select(undefined),
            )
          }
        />
      </Dialog>
    </Page>
  );
}
