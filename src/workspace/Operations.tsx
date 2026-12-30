import { useState, useEffect } from 'react';

import { randomUUID } from 'expo-crypto';
import { Act, T, Line, Field, Page, Panel, Tabs, Status, Problem } from './ui';
import { useJob, useDelay, type Row } from './data';
import { useResource, write } from './owner/api';
import { human } from './owner/model';

function number(value: string) {
  if (!value?.trim() || !Number.isFinite(Number(value)))
    throw Error('Enter a number in each required field.');
  return Number(value);
}
export function Retention() {
  const data = useResource('/trade/proof-retention'),
    job = useJob(),
    [reason, set] = useState('');
  return (
    <Page title="Handoff retention">
      <Panel>
        <T bold>Completed handoffs</T>
        <Status query={data}>
          {data.data?.days ? (
            <>
              <T>
                Keep courier and pickup evidence for {data.data.days} days. {data.data.count} expired
                references in this group. Removal is permanent and preserves invoices, consent records and
                clinical history.
              </T>
              {!!data.data.count && (
                <>
                  <Field label="Approval for permanent removal" value={reason} onChange={set} />
                  <Act
                    label="Remove expired handoff evidence"
                    kind="danger"
                    busy={job.pending}
                    disabled={reason.trim().length < 3}
                    onPress={() =>
                      job.run(
                        () =>
                          write('/trade/proof-retention', 'post', {
                            reason,
                            preview: data.data?.preview,
                            confirmed: true,
                          }),
                        'Expired references removed',
                        () => set(''),
                      )
                    }
                  />
                </>
              )}
            </>
          ) : (
            <T>No retention period configured. Evidence is preserved.</T>
          )}
        </Status>
        <Problem error={job.error} />
      </Panel>
    </Page>
  );
}
export function Moves() {
  const [tab, set] = useState('Transfers'),
    [q, search] = useState(''),
    [lot, choose] = useState<Row>(),
    [dest, to] = useState(''),
    [amount, qty] = useState(''),
    [key, rekey] = useState(() => randomUUID());
  const job = useJob(),
    query = useResource('/trade/moves', { q: useDelay(q) }, true, 20000),
    data = query.data;
  const places: Row[] = data?.places || [],
    place = (id: string) => places.find((p) => p.id === id);
  return (
    <Page
      title="Stock transfers"
      subtitle="Request an exact lot, confirm the package and reconcile the receiving count."
    >
      <Tabs items={['Transfers', 'Branch stock']} value={tab} onChange={set} />
      <Status query={query}>
        {data && (
          <>
            {tab === 'Branch stock' ? (
              <>
                <Field
                  label="Medicine or batch"
                  value={q}
                  onChange={(v) => {
                    search(v);
                    choose(undefined);
                  }}
                />
                {lot && (
                  <Panel>
                    <T bold>
                      {lot.name} · {lot.batch_number} from {place(lot.location)?.name}
                    </T>
                    <T muted>Choose receiving location</T>
                    <Line>
                      {places
                        .filter((p) => p.id !== lot.location && (p.mine || place(lot.location)?.mine))
                        .map((p) => (
                          <Act
                            key={p.id}
                            kind={dest === p.id ? 'solid' : 'outline'}
                            label={p.name}
                            onPress={() => to(p.id)}
                          />
                        ))}
                    </Line>
                    <Field label="Units to move" number value={amount} onChange={qty} />
                    <Act
                      label="Request transfer"
                      busy={job.pending}
                      disabled={!dest || !amount}
                      onPress={() =>
                        job.run(
                          () =>
                            write('/trade/moves', 'post', {
                              source: lot.location,
                              destination: dest,
                              batch: lot.id,
                              quantity: number(amount),
                              key,
                            }),
                          'Transfer requested',
                          () => {
                            set('Transfers');
                            choose(undefined);
                            qty('');
                            rekey(randomUUID());
                          },
                        )
                      }
                    />
                    <Problem error={job.error} />
                  </Panel>
                )}
                {data.lots.map((l: Row) => (
                  <Panel key={l.location + l.id}>
                    <T bold>
                      {l.name} · {l.batch_number}
                    </T>
                    <T>
                      {place(l.location)?.name} · {l.available} available · expires{' '}
                      {String(l.expiry_date).slice(0, 10)}
                    </T>
                    <Act
                      label={'Select ' + l.batch_number}
                      kind="outline"
                      disabled={!Number(l.available)}
                      onPress={() => {
                        choose(l);
                        to('');
                        job.clear();
                      }}
                    />
                  </Panel>
                ))}
                {!data.lots.length && <T muted>No matching lots</T>}
              </>
            ) : (
              <>
                {!data.transfers.length && <T muted>Select a lot from Branch stock to begin.</T>}
                {data.transfers.map((r: Row) => (
                  <Move
                    key={r.id + r.status}
                    r={r}
                    mine={
                      !!place(
                        ['IN_TRANSIT', 'VARIANCE_REVIEW'].includes(r.status)
                          ? r.destination_location_id
                          : r.source_location_id,
                      )?.mine
                    }
                  />
                ))}
              </>
            )}
          </>
        )}
      </Status>
    </Page>
  );
}
function Move({ r, mine }: { r: Row; mine: boolean }) {
  const job = useJob(),
    [reference, change] = useState(''),
    [count, set] = useState('');
  const actions: Record<string, string[]> = {
    REQUESTED: ['RESERVE', 'Approve and reserve'],
    READY_TO_PICK: ['PICK', 'Confirm pick', 'Picked lot number'],
    PICKED: ['PACK', 'Pack transfer', 'Package seal'],
    PACKED: ['SEND', 'Dispatch package'],
    IN_TRANSIT: ['RECEIVE', 'Receive package', 'Verify package seal'],
    VARIANCE_REVIEW: ['WRITE_OFF', 'Approve shortage write-off', 'Investigation and approval'],
  };
  const [action, label, field] = actions[r.status] || [];
  function step(action: string) {
    return job.run(
      () =>
        write('/trade/moves/step', 'post', {
          id: r.id,
          action,
          reference,
          count: action === 'RECEIVE' ? number(count) : undefined,
        }),
      'Transfer updated',
    );
  }
  return (
    <Panel>
      <T muted>
        {r.transfer_number} · {r.source_name} → {r.destination_name}
      </T>
      <T bold>
        {r.name} · {r.batch_number} · {r.quantity} units
      </T>
      <T>
        {human(r.status)}
        {r.received != null ? ' · ' + r.received + ' received · ' + (r.quantity - r.received) + ' short' : ''}
      </T>
      {r.resolution && <T>{r.resolution}</T>}
      {action && mine && (
        <>
          {field && <Field label={field} value={reference} onChange={change} />}
          {action === 'RECEIVE' && <Field label="Units received" number value={count} onChange={set} />}
          <Line>
            <Act label={label} busy={job.pending} onPress={() => step(action)} />
            {action !== 'RECEIVE' && action !== 'WRITE_OFF' && (
              <Act
                label="Cancel request"
                kind="quiet"
                disabled={job.pending}
                onPress={() => step('CANCEL')}
              />
            )}
          </Line>
        </>
      )}
      <Problem error={job.error} />
    </Panel>
  );
}
export function Cold() {
  const query = useResource('/trade/cold', undefined, true, 15000),
    data = query.data,
    job = useJob();
  const [v, set] = useState<Row>({}),
    [tab, select] = useState('Lots'),
    [result, show] = useState<Row>();
  const field = (k: string, label: string) => (
    <Field label={label} value={v[k] || ''} onChange={(s) => set({ ...v, [k]: s })} />
  );
  function submit(kind: string, batch?: string) {
    return job.run(
      async () =>
        show(
          await write('/trade/cold', 'post', {
            kind,
            batch,
            temp: number(v.temp),
            fridge: v.fridge,
            reason: v.reason,
            ...(kind === 'RECEIVE' ? { low: number(v.low), high: number(v.high) } : {}),
          }),
        ),
      'Temperature record saved',
      () => set({}),
    );
  }
  return (
    <Page
      title="Cold chain"
      subtitle="Use the approved product limits. A normal fridge reading alone cannot release a hold."
    >
      <Tabs
        value={tab}
        items={['Lots', 'Log fridge', 'History']}
        onChange={(s) => {
          select(s);
          set({});
          show(undefined);
          job.clear();
        }}
      />
      <Status query={query}>
        {data && (
          <>
            {result && (
              <T bold>
                {result.lots} lots logged · {result.alerts} excursions
              </T>
            )}
            {tab === 'Log fridge' ? (
              <Panel>
                {field('fridge', 'Fridge ID')}
                {field('temp', 'Temperature °C')}
                <Act label="Record fridge reading" busy={job.pending} onPress={() => submit('LOG')} />
              </Panel>
            ) : tab === 'History' ? (
              data.events.map((e: Row) => (
                <Panel key={e.id}>
                  <T bold>
                    {e.name} · {e.batch_number} · {human(e.kind)}
                  </T>
                  <T>
                    {new Date(e.recorded_at).toLocaleString()} · {e.fridge || 'Receiving'} · {e.temp ?? '—'}{' '}
                    °C
                  </T>
                  {e.reason && <T>{e.reason}</T>}
                </Panel>
              ))
            ) : (
              <>
                <T bold>{data.lots.filter((l: Row) => l.held).length} lots on hold</T>
                {data.lots.map((l: Row) => (
                  <Panel key={l.id}>
                    <T bold>
                      {l.name} · {l.batch_number} · {l.quantity_remaining} units
                    </T>
                    <T>
                      {l.held ? 'Quarantined' : 'Monitored'} ·{' '}
                      {l.fridge
                        ? l.fridge + ' · ' + l.low_c + ' to ' + l.high_c + ' °C'
                        : 'Receiving check required'}
                    </T>
                    {l.held && (l.arrival_pending || data.release) && (
                      <Act
                        label={(l.arrival_pending ? 'Check ' : 'Review ') + l.batch_number}
                        kind="outline"
                        onPress={() => {
                          job.clear();
                          set({ id: l.id });
                        }}
                      />
                    )}
                    {v.id === l.id && l.held && (
                      <>
                        {l.arrival_pending ? (
                          <>
                            {field('fridge', 'Fridge ID')}
                            {field('low', 'Minimum °C')}
                            {field('high', 'Maximum °C')}
                          </>
                        ) : (
                          field('reason', 'Release authorization and rationale')
                        )}
                        {field('temp', 'Temperature °C')}
                        <Act
                          label={l.arrival_pending ? 'Check delivery' : 'Authorize release'}
                          busy={job.pending}
                          onPress={() => submit(l.arrival_pending ? 'RECEIVE' : 'RELEASE', l.id)}
                        />
                      </>
                    )}
                  </Panel>
                ))}
              </>
            )}
            <Problem error={job.error} />
          </>
        )}
      </Status>
    </Page>
  );
}
const root = '/medical/operations/visit-prescriptions',
  path = root + '/fulfilment';
export function Handoffs() {
  const [tab, set] = useState('Orders'),
    [q, search] = useState(''),
    [invoice, select] = useState<Row>(),
    [due, date] = useState(''),
    [evidence, record] = useState(''),
    [pin, show] = useState('');
  const query = useResource(path, { q: useDelay(q) }, true, 20000),
    data = query.data,
    job = useJob();
  useEffect(() => {
    if (pin) {
      const t = setTimeout(() => show(''), 60000);
      return () => clearTimeout(t);
    }
  }, [pin]);
  function start(type: string) {
    return job.run(async () => {
      const result = await write(path, 'post', { action: 'START', id: invoice!.id, type });
      show(result.code);
      set('Orders');
      select(undefined);
    }, 'Order prepared');
  }
  return (
    <Page
      title="Refills and pickup"
      subtitle="Use a paid invoice. Verify the patient before handing over a code."
    >
      <Tabs
        value={tab}
        items={['Orders', 'Reservations', 'Reminders', 'New']}
        onChange={(s) => {
          set(s);
          job.clear();
          select(undefined);
          show('');
        }}
      />
      <Problem error={job.error} />
      {pin && (
        <Panel>
          <T bold>Patient code · {pin}</T>
          <T>Share privately with the patient. Valid for 24 hours.</T>
          <Act label="Hide code" onPress={() => show('')} />
        </Panel>
      )}
      <Status query={query}>
        {data && (
          <>
            {tab === 'New' ? (
              <>
                <Field
                  label="Find invoice"
                  value={q}
                  onChange={(s) => {
                    search(s);
                    select(undefined);
                  }}
                />
                {invoice && (
                  <Panel>
                    <T bold>
                      {invoice.name} · {invoice.invoice_number}
                    </T>
                    <Line>
                      <Act label="Prepare pickup" onPress={() => start('STORE_PICKUP')} busy={job.pending} />
                      <Act
                        label="Prepare delivery"
                        onPress={() => start('HOME_DELIVERY')}
                        busy={job.pending}
                      />
                    </Line>
                    <T muted>
                      Record explicit permission for one manual refill reminder. No automatic messages.
                    </T>
                    <Field label="Reminder date" placeholder="YYYY-MM-DD" value={due} onChange={date} />
                    <Field label="Opt-in reference" value={evidence} onChange={record} />
                    <Act
                      label="Record opt-in"
                      disabled={!due || !evidence}
                      onPress={() =>
                        job.run(
                          () =>
                            write(path, 'post', {
                              id: invoice.id,
                              action: 'REMINDER',
                              consent: true,
                              due,
                              evidence,
                            }),
                          'Reminder scheduled',
                          () => {
                            record('');
                            date('');
                            set('Reminders');
                          },
                        )
                      }
                    />
                  </Panel>
                )}
                {data.sales.map((s: Row) => (
                  <Act
                    key={s.id}
                    kind="outline"
                    label={s.invoice_number + ' · ' + s.name + ' · ' + s.customer_id.slice(-6)}
                    onPress={() => {
                      select(s);
                      record('');
                      date('');
                    }}
                  />
                ))}
              </>
            ) : tab === 'Reminders' ? (
              <>
                {!data.reminders.length && <T muted>No pending reminders.</T>}
                {data.reminders.map((r: Row) => (
                  <Panel key={r.id}>
                    <T bold>
                      {r.name} · {r.customer_id.slice(-6)} · {r.invoice_number}
                    </T>
                    <T>
                      {r.due_now ? 'Due now' : 'Scheduled'} · {String(r.due).slice(0, 10)}
                    </T>
                    <Line>
                      {r.due_now && (
                        <Act
                          label="Mark contacted"
                          onPress={() =>
                            job.run(
                              () => write(path, 'post', { id: r.id, action: 'REMIND' }),
                              'Contact recorded',
                            )
                          }
                        />
                      )}
                      <Act
                        label="Withdraw consent"
                        kind="outline"
                        onPress={() =>
                          job.run(
                            () => write(path, 'post', { id: r.id, action: 'REVOKE' }),
                            'Reminder withdrawn',
                          )
                        }
                      />
                    </Line>
                  </Panel>
                ))}
              </>
            ) : tab === 'Reservations' ? (
              <>
                <T muted>Reserve lots from a verified prescription. Release unused holds here.</T>
                {data.holds.map((h: Row) => (
                  <Panel key={h.id}>
                    <T bold>
                      {h.name} · {h.batch_number} · {h.quantity} units
                    </T>
                    <T>{new Date(h.started_at).toLocaleString()}</T>
                    <Act
                      label="Release reservation"
                      onPress={() =>
                        job.run(
                          () => write(root + '/holds/' + h.id + '/release', 'post', {}),
                          'Stock released',
                        )
                      }
                    />
                  </Panel>
                ))}
              </>
            ) : (
              <>
                {!data.orders.length && <T muted>Choose New to prepare an invoice for pickup or delivery.</T>}
                {data.orders.map((o: Row) => (
                  <Handoff key={o.id + o.status} o={o} show={show} />
                ))}
              </>
            )}
          </>
        )}
      </Status>
    </Page>
  );
}
function Handoff({ o, show }: { o: Row; show: (pin: string) => void }) {
  const [code, set] = useState(''),
    [proof, change] = useState(''),
    job = useJob();
  function move(action: string) {
    return job.run(async () => {
      const r = await write(path, 'post', {
        id: o.id,
        action,
        code: action === 'COMPLETE' ? code : undefined,
        proof,
      });
      if (r.invalid) throw Error('Incorrect patient code.');
      show(r.code || '');
      set('');
      change('');
    }, 'Order updated');
  }
  return (
    <Panel>
      <T bold>
        {o.name} · {o.invoice_number}
      </T>
      <T>
        {o.order_number} · {human(o.status)}
      </T>
      {o.header_id && <T>Linked prescription · {o.header_id.slice(-8)}</T>}
      {o.proof && <T>{o.proof}</T>}
      {!o.completed_at && (
        <>
          <Field label="Courier, verification or handoff evidence" value={proof} onChange={change} />
          {o.status === 'PACKED' ? (
            <Act label="Send for delivery" busy={job.pending} onPress={() => move('SEND')} />
          ) : (
            <>
              <Field label="Patient code" number value={code} onChange={set} />
              <Act
                label={o.status === 'READY_FOR_PICKUP' ? 'Confirm pickup' : 'Confirm delivery'}
                busy={job.pending}
                onPress={() => move('COMPLETE')}
              />
            </>
          )}
          <Line>
            <Act
              label="Reissue after ID check"
              kind="outline"
              disabled={proof.length < 3}
              onPress={() => move('RESET')}
            />
            <Act
              label="Cancel handoff only"
              kind="quiet"
              disabled={proof.length < 3}
              onPress={() => move('CANCEL')}
            />
          </Line>
          <T muted>Cancellation leaves the paid invoice in place. Process refunds separately.</T>
          <Problem error={job.error} />
        </>
      )}
    </Panel>
  );
}
