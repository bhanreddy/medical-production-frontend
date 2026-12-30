import { PrescriberInbox } from './DispensingDesk';
import React, { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { Act, Field, Line, Panel, Problem, Status, T } from '../ui';
import { type Row, useJob, isDay } from '../data';
import { Section } from '../owner/Display';
import { human } from '../owner/model';
import { useResource, write } from '../owner/api';

export const blankMedicine = () => ({ name: '', quantity: '', unit: '', instructions: '' });
export function linePayload(lines: Row[]) {
  if (
    !lines.length ||
    lines.some(
      (l) =>
        !l.name.trim() ||
        !l.instructions.trim() ||
        !l.unit.trim() ||
        !Number.isSafeInteger(Number(l.quantity)) ||
        Number(l.quantity) <= 0,
    )
  )
    throw Error('Complete every medicine, quantity, unit and instruction.');
  return lines.map((l) => ({ ...l, quantity: Number(l.quantity) }));
}
export function MedicineRows({ lines, set }: { lines: Row[]; set: (lines: Row[]) => void }) {
  return (
    <>
      {lines.map((l, i) => {
        const change = (key: string, value: string) =>
          set(lines.map((r, n) => (i === n ? { ...r, [key]: value } : r)));
        return (
          <Panel key={i}>
            <Line>
              <T bold>Medicine {i + 1}</T>
              {lines.length > 1 && (
                <Act
                  compact
                  kind="quiet"
                  label="Remove"
                  onPress={() => set(lines.filter((_, n) => i !== n))}
                />
              )}
            </Line>
            <Field label="Medicine and strength" value={l.name} onChange={(v) => change('name', v)} />
            <Line>
              <Field
                label="Quantity"
                number
                value={String(l.quantity)}
                onChange={(v) => change('quantity', v)}
                style={{ flex: 1, minWidth: 95 }}
              />
              <Field
                label="Unit"
                placeholder="tablet, strip, bottle"
                value={l.unit}
                onChange={(v) => change('unit', v)}
                style={{ flex: 2, minWidth: 140 }}
              />
            </Line>
            <Field
              label="Dose, route, frequency and duration"
              value={l.instructions}
              onChange={(v) => change('instructions', v)}
            />
          </Panel>
        );
      })}
      <Act kind="outline" label="Add medicine" onPress={() => set([...lines, blankMedicine()])} />
    </>
  );
}
export function calculatedDay(issue: string, days: number) {
  if (!days || !isDay(issue)) return '';
  const d = new Date(issue + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + Number(days) - 1);
  return d.toISOString().slice(0, 10);
}
function Orders({ path, data }: { path: string; data: Row }) {
  const job = useJob(),
    [writing, show] = useState(false),
    [lines, set] = useState<Row[]>([blankMedicine()]),
    [override, change] = useState(''),
    [key, rekey] = useState(() => randomUUID());
  const deadline = override || calculatedDay(data.today, data.pickup_days);
  function send(paper: boolean) {
    job.run(
      async () => {
        if (!paper && (!isDay(deadline) || deadline < data.today)) throw Error('Enter the last pickup date.');
        await write(path + '/prescriptions', 'post', {
          source: paper ? 'PAPER' : 'DIGITAL',
          request_key: key,
          ...(paper ? {} : { lines: linePayload(lines), deadline }),
        });
      },
      paper ? 'Paper prescription available at the pharmacy.' : 'Medicines signed and sent to the pharmacy.',
      () => {
        rekey(randomUUID());
        show(false);
        set([blankMedicine()]);
        change('');
      },
    );
  }
  return (
    <Section title="Prescribe medicines">
      {data.linked && <PrescriberInbox key={path} path={path} />}
      {!data.linked ? (
        <T>Link a pharmacy in the hospital settings before sending orders.</T>
      ) : writing ? (
        <>
          <MedicineRows lines={lines} set={set} />
          <Field label="Last pickup date" placeholder="YYYY-MM-DD" value={deadline} onChange={change} />
          <T muted>
            {data.pickup_days
              ? 'Hospital default is ' + data.pickup_days + ' days including today.'
              : 'Set a pickup date for this prescription.'}
          </T>
          <Line>
            <Act label="Sign and send" kind="solid" busy={job.pending} onPress={() => send(false)} />
            <Act label="Close" kind="quiet" onPress={() => show(false)} />
          </Line>
        </>
      ) : (
        <Line>
          <Act label="Digital prescription" kind="solid" onPress={() => show(true)} />
          <Act label="Paper prescription" kind="outline" busy={job.pending} onPress={() => send(true)} />
        </Line>
      )}
      <Problem error={job.error} />
    </Section>
  );
}
function Review({ l, path, admitted, visit }: { l: Row; path: string; admitted: boolean; visit: string }) {
  const job = useJob(),
    [qty, set] = useState(String(l.remaining));
  function decide(destination: string, discharge = false, stop = false) {
    job.run(async () => {
      const n = stop ? 0 : Number(qty);
      if (!stop && (!Number.isInteger(n) || n < 1 || n > l.remaining))
        throw Error('Check the quantity to continue.');
      await write(path + '/medicine-review', 'post', {
        revision: l.revision,
        line_id: l.id,
        destination,
        quantity: n,
        discharge,
      });
    }, 'Medicine review saved.');
  }
  return (
    <Panel>
      <T bold>
        {l.name || 'Paper prescription awaiting transcription'} · {l.visit_number}
      </T>
      {!l.id ? (
        <T muted>The pharmacy must enter these medicines before you can review them.</T>
      ) : (
        <>
          <T>
            {l.supplied} supplied · {l.remaining} {l.unit} remaining ·{' '}
            {l.hold ? 'On hold for ' + human(l.hold) : human(l.destination)}
          </T>
          {!!l.review && <T bold>Discharge decision saved · {JSON.parse(l.review).quantity} for home</T>}
          <Field label="Quantity to continue" number value={qty} onChange={set} />
          <T muted>Confirming a smaller quantity stops the rest.</T>
          <Line>
            {admitted && l.visit_id === visit && (
              <Act compact label="Confirm ward" onPress={() => decide('WARD')} busy={job.pending} />
            )}
            <Act compact label="Confirm pickup" onPress={() => decide('HOME')} busy={job.pending} />
            {admitted && (
              <Act
                compact
                label="Approve for discharge"
                onPress={() => decide('HOME', true)}
                busy={job.pending}
              />
            )}
            <Act
              compact
              kind="danger"
              label="Stop balance"
              onPress={() => decide('HOME', false, true)}
              busy={job.pending}
            />
          </Line>
        </>
      )}
      <Problem error={job.error} />
    </Panel>
  );
}
function VisitDetail({ v }: { v: Row }) {
  const [report, open] = useState('');
  return (
    <>
      <T bold>Tests and reports</T>
      {!v.tests.length && <T muted>No test orders recorded.</T>}
      {v.tests.map((t: Row) => (
        <Panel key={t.id}>
          <Line>
            <T bold>{t.title}</T>
            <T>{human(t.status)}</T>
            {t.report_id && (
              <Act
                compact
                label={report === t.id ? 'Hide report' : 'View report'}
                kind="outline"
                onPress={() => open(report === t.id ? '' : t.id)}
              />
            )}
          </Line>
          {report === t.id && <T>{t.report}</T>}
        </Panel>
      ))}
      <T bold>Medicines and supply</T>
      {!v.medicines.length && !v.legacy.length && <T muted>No medicine orders recorded.</T>}
      {v.medicines.map((l: Row) => (
        <Panel key={l.id}>
          <T bold>
            {l.name} · {l.quantity} {l.unit} prescribed
          </T>
          <T>{l.instructions}</T>
          <T muted>
            {l.source === 'PAPER' ? 'Paper · entered by pharmacy' : 'Digital'} · {l.doctor_name} · Last pickup
            date {l.deadline}
          </T>
          {l.supplies.map((a: Row, i: number) => (
            <T key={i}>
              {new Date(a.dispensed_at).toLocaleString()} ·{' '}
              {a.destination === 'WARD' ? 'Issued to ward' : 'Collected'} {a.quantity_dispensed} {l.unit}
              {Number(a.returned) > 0 ? ' · Returned ' + a.returned : ''}
            </T>
          ))}
          {l.product && <T>Verified product · {l.product}</T>}
          <T bold>
            {l.dispensed_quantity || 0} supplied{l.closed ? ' · ' + l.closed + ' closed' : ''}
            {l.remaining
              ? ' · ' + l.remaining + ' ' + (l.expired ? 'expired' : l.hold ? 'on hold' : 'pending')
              : ''}
          </T>
          {l.actions
            .filter((a: Row) => ['STOPPED', 'DECLINED'].includes(a.action))
            .map((a: Row, i: number) => (
              <T key={i}>
                {human(a.action)} · {a.quantity} · {a.detail}
              </T>
            ))}
        </Panel>
      ))}
      {v.legacy.map((l: Row) => (
        <T key={l.id}>{l.title} · Supply unverified</T>
      ))}
      {v.entries.map((e: Row) => (
        <T key={e.id}>
          {e.kind === 'MEDICATION' ? 'Nursing medication record' : human(e.kind)}
          {e.replaces_id ? ' (amended)' : ''} · {e.details}
        </T>
      ))}
    </>
  );
}
function HistoryRows({ data, path, first }: { data: Row; path: string; first: boolean }) {
  const [selected, select] = useState<string | null>(first ? data.visits[0]?.id : null),
    [more, load] = useState(false);
  const detail = useResource(path, { prior: selected }, !!selected && selected !== data.expanded?.id, 30000);
  const page = useResource(path, { cursor: data.next }, more && data.next != null, 30000);
  return (
    <>
      {data.visits.map((v: Row, i: number) => (
        <Panel key={v.id}>
          <Line>
            <T bold>
              {first && i === 0 ? 'Last visit · ' : ''}
              {String(v.visit_date).slice(0, 10)} · {v.inpatient ? 'IPD' : 'OPD'} · {v.visit_number}
            </T>
            <Act
              label={selected === v.id ? 'Collapse' : 'Open visit'}
              kind="outline"
              compact
              onPress={() => select(selected === v.id ? null : v.id)}
            />
          </Line>
          <T muted>{v.doctor_name || 'Doctor unassigned'}</T>
          {selected === v.id &&
            (data.expanded?.id === v.id ? (
              <VisitDetail v={data.expanded} />
            ) : (
              <Status query={detail}>
                {detail.data?.expanded && <VisitDetail v={detail.data.expanded} />}
              </Status>
            ))}
        </Panel>
      ))}
      {data.next != null &&
        (more ? (
          <Status query={page}>
            {page.data && <HistoryRows data={page.data} path={path} first={false} />}
          </Status>
        ) : (
          <Act label="Older visits" onPress={() => load(true)} />
        ))}
    </>
  );
}
export function VisitHistory({
  query,
  path,
  canPrescribe,
  visit,
}: {
  query: ReturnType<typeof useResource<Row>>;
  path: string;
  canPrescribe: boolean;
  visit: string;
}) {
  const data = query.data;
  return (
    <Status query={query}>
      {data && (
        <>
          <Section title="Previous visits">
            {data.visits.length ? (
              <HistoryRows first data={data} path={path + '/history'} />
            ) : (
              <T muted>No previous visits.</T>
            )}
          </Section>
          {canPrescribe && data.enabled && <Orders path={path} data={data} />}
          {canPrescribe && !!data.pending.length && (
            <Section title="Outstanding medicines">
              {data.pending.map((l: Row) => (
                <Review
                  key={(l.id || l.header_id) + l.revision}
                  l={l}
                  path={path}
                  admitted={data.admitted}
                  visit={visit}
                />
              ))}
            </Section>
          )}
          {(!!data.current.medicines.length || !!data.current.tests.length) && (
            <Section title="This visit">
              <VisitDetail v={data.current} />
            </Section>
          )}
        </>
      )}
    </Status>
  );
}
