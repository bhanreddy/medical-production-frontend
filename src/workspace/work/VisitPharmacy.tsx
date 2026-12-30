import { ReviewLine, Sharing, Transcribe } from './DispensingDesk';
import React, { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import type { DocumentPickerAsset } from 'expo-document-picker';
import { Act, Field, Line, Panel, Problem, Status, T, go } from '../ui';
import { api, type Row, useDelay, useJob } from '../data';
import { pick } from '../files';
import { useResource, write } from '../owner/api';
import { human } from '../owner/model';
import { Section } from '../owner/Display';
import { useWork } from './context';
import { MedicineRows, blankMedicine, calculatedDay, linePayload } from './VisitHistory';

const root = '/medical/operations',
  orders = root + '/visit-prescriptions';
export function VisitPharmacy() {
  const [code, set] = useState(''),
    [hits, found] = useState<Row[] | null>(null),
    [visit, choose] = useState<Row>(),
    [selected, open] = useState(''),
    [offset, page] = useState(0),
    job = useJob();
  const queue = useResource<Row[]>(orders, { visit_id: visit?.id, offset }, !selected, 20000);
  const detail = useResource(orders + '/' + selected + '/bill', undefined, !!selected, 20000);
  const [requestKey, next] = useState(() => randomUUID());
  function start() {
    job.run(async () => {
      const r = await write(root + '/paper-drafts', 'post', {
        visit_id: visit!.id,
        request_key: requestKey,
        separate: !!queue.data?.length,
      });
      open(r.id);
      next(randomUUID());
    });
  }
  if (selected)
    return (
      <Section
        title="Visit prescription"
        action={<Act label="Back to queue" kind="outline" onPress={() => open('')} />}
      >
        <Status query={detail}>
          {detail.data && <RxDetail key={selected + ':' + detail.data.revision} data={detail.data} />}
        </Status>
      </Section>
    );
  return (
    <Section title="Hospital prescriptions">
      <Line>
        <Field
          label="Hospital patient ID"
          placeholder="From the patient card or receipt"
          value={code}
          onChange={(v) => {
            set(v);
            found(null);
            choose(undefined);
            page(0);
          }}
          style={{ flex: 1, minWidth: 180 }}
        />
        <Act
          label="Find visits"
          busy={job.pending}
          disabled={!code.trim()}
          onPress={() =>
            job.run(async () => {
              choose(undefined);
              page(0);
              const { data } = await api.post(root + '/visit-lookup', { patient_code: code.trim() });
              found(data.data);
            })
          }
        />
      </Line>
      <Problem error={job.error} />
      {hits && !hits.length && <T muted>No eligible visits found for that ID at this pharmacy.</T>}
      {hits?.map((v) => (
        <Line key={v.id}>
          <T>
            {v.full_name} · {v.patient_code} · {v.visit_number} · {String(v.visit_date).slice(0, 10)} ·{' '}
            {v.doctor_name}
          </T>
          <Act
            compact
            label="Select visit"
            onPress={() => {
              choose(v);
              page(0);
              next(randomUUID());
            }}
          />
        </Line>
      ))}
      <Line>
        <T bold>{visit ? visit.full_name + ' · ' + visit.visit_number : 'Waiting for pharmacy'}</T>
        {visit && (
          <Act
            compact
            label="All requests"
            kind="quiet"
            onPress={() => {
              choose(undefined);
              found(null);
              set('');
              page(0);
            }}
          />
        )}
      </Line>
      <Status query={queue}>
        {queue.data?.map((r) => (
          <Panel key={r.id}>
            <Line>
              <T bold>
                {r.patient_code} · {r.full_name}
              </T>
              <T>
                {r.visit_number} · {String(r.visit_date).slice(0, 10)} · {r.doctor_name}
              </T>
            </Line>
            <Line>
              <T>
                {human(r.source)} · {human(r.state)} · Ward {r.ward} · Take home {r.home} · Clarifications{' '}
                {r.questions}
                {r.deadline ? ' · Last pickup ' + r.deadline : ''}
              </T>
              <Act
                label={r.state === 'DRAFT' ? 'Enter medicines' : 'Open prescription'}
                compact
                kind="outline"
                onPress={() => open(r.id)}
              />
            </Line>
          </Panel>
        ))}
        {!queue.data?.length && <T muted>No requests in this list.</T>}
        {visit && queue.data && !queue.data.some((r) => r.state === 'DRAFT') && (
          <>
            {!!queue.data.length && <T>For a copy or a later pickup, open the existing order above.</T>}
            <Act
              label={queue.data.length ? 'Start a separate paper prescription' : 'Enter paper prescription'}
              busy={job.pending}
              onPress={start}
            />
          </>
        )}
        <Line>
          {offset > 0 && <Act label="Previous" onPress={() => page(offset - 50)} />}
          {queue.data?.length === 50 && <Act label="More" onPress={() => page(offset + 50)} />}
        </Line>
      </Status>
    </Section>
  );
}
function CustomerLink({ data }: { data: Row }) {
  const [query, set] = useState(''),
    q = useDelay(query),
    [chosen, choose] = useState<Row>();
  const job = useJob();
  const results = useResource<Row[]>(root + '/visit-customers', { q }, q.trim().length >= 2);
  return (
    <Panel>
      <T bold>
        Confirm customer once · {data.full_name} · {data.patient_code}
      </T>
      <T muted>Verify identity with the patient. A shared number can belong to another family member.</T>
      <Field
        label="Search pharmacy customers"
        value={query}
        onChange={(v) => {
          set(v);
          choose(undefined);
        }}
        placeholder="Name or phone"
      />
      <Problem error={results.error || job.error} />
      {results.data?.map((r) => (
        <Act
          key={r.id}
          label={r.name + ' · ' + (r.phone || 'No phone') + ' · ' + r.id.slice(-6)}
          kind={chosen?.id === r.id ? 'solid' : 'outline'}
          onPress={() => choose(r)}
        />
      ))}
      <Line>
        <Act
          label="New customer"
          kind={chosen && !chosen.id ? 'solid' : 'outline'}
          onPress={() => choose({ name: data.full_name })}
        />
        {chosen && (
          <Act
            label={'Confirm ' + (chosen.id ? 'existing' : 'new') + ' customer · ' + chosen.name}
            busy={job.pending}
            onPress={() =>
              job.run(
                () =>
                  write(root + '/patient-links', 'post', {
                    visit_id: data.visit_id,
                    confirmed: true,
                    customer_id: chosen.id,
                  }),
                'Customer linked.',
              )
            }
          />
        )}
      </Line>
    </Panel>
  );
}
function Product({ line, onPick }: { line: Row; onPick: (p: Row | null) => void }) {
  const [value, set] = useState<string>(line.name),
    [active, search] = useState(false),
    q = useDelay(value);
  const products = useResource<Row[]>(root + '/visit-products', { q }, active && q.length > 0);
  return (
    <>
      <Line>
        <Field
          label="Find stock product"
          value={value}
          onChange={(v) => {
            set(v);
            search(true);
            onPick(null);
          }}
          style={{ flex: 1, minWidth: 170 }}
        />
        <Act compact label={active ? 'Close' : 'Search'} onPress={() => search(!active)} />
      </Line>
      {active && (
        <>
          <Problem error={products.error} />
          {products.data?.map((m) => (
            <Act
              key={m.id}
              label={[m.name, m.strength, m.sale_unit].filter(Boolean).join(' · ')}
              kind="outline"
              onPress={() => {
                set(m.name);
                search(false);
                onPick(m);
              }}
            />
          ))}
          {products.data?.length === 0 && <T muted>Unavailable. Leave unmatched for later.</T>}
        </>
      )}
    </>
  );
}
function RxDetail({ data: d }: { data: Row }) {
  const job = useJob(),
    path = orders + '/' + d.id,
    work = useWork().active!;
  const [author, setAuthor] = useState(d.doctor_name),
    [reg, setReg] = useState(d.registration?.startsWith('REG-EMP-') ? '' : d.registration),
    [date, setDate] = useState(d.issued_on),
    [override, change] = useState(d.deadline || '');
  const [lines, setLines] = useState<Row[]>(d.draft || [blankMedicine()]),
    [editing, edit] = useState(!d.draft && d.state === 'DRAFT');
  const [file, select] = useState<DocumentPickerAsset | null>(null),
    [products, pickProduct] = useState<Record<number, Row | null>>({});
  const source: Row[] = d.state === 'DRAFT' ? d.draft || [] : d.lines;
  const needsReg = d.registration?.startsWith('REG-EMP-');
  function verify() {
    job.run(async () => {
      const payload = {
        revision: d.revision,
        products: source.map((_, i) => products[i]?.id || null),
        registration: reg,
      };

      if (file) {
        const form = new FormData();
        form.append('payload', JSON.stringify(payload));
        form.append(
          'file',
          file.file ?? ({ uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob),
        );
        await api.post(path + '/verify', form, { headers: { 'Content-Type': 'multipart/form-data' } });
      } else await write(path + '/verify', 'post', payload);
    }, 'Prescription verified. Check the quantities to supply.');
  }
  return (
    <>
      <Panel>
        <T bold>
          {d.full_name} · {d.patient_code} · {d.visit_number}
        </T>
        <T>
          {d.doctor_name} · {human(d.source)} · {d.issued_on}
        </T>
        {d.customer && (
          <T>
            Customer · {d.customer.name} · {d.customer.phone || 'No phone'}
          </T>
        )}
        {!!d.deadline && (
          <T bold>
            {d.expired ? 'Expired' : 'Last pickup date'} · {d.deadline}
          </T>
        )}
      </Panel>
      {d.customer && d.state === 'VERIFIED' && <Sharing path={path} d={d} />}
      {!d.customer && <CustomerLink data={d} />}
      {editing ? (
        <>
          <Transcribe
            path={path}
            add={(name) =>
              setLines([...lines.filter((l) => Object.values(l).some(Boolean)), { ...blankMedicine(), name }])
            }
          />
          <T bold>Enter all medicines, including unavailable items</T>
          <Field label="Prescriber on paper" value={author} onChange={setAuthor} />
          <Field label="Registration on paper" value={reg} onChange={setReg} />
          <Field
            label="Original prescription date"
            placeholder="YYYY-MM-DD"
            value={date}
            onChange={(v) => {
              setDate(v);
              change('');
            }}
          />
          <Field
            label="Last pickup date · use the doctor's override if written"
            placeholder="YYYY-MM-DD"
            value={override || calculatedDay(date, d.pickup_days)}
            onChange={change}
          />
          <MedicineRows lines={lines} set={setLines} />
          <Act
            busy={job.pending}
            label="Save transcription"
            onPress={() =>
              job.run(
                () =>
                  write(root + '/paper-drafts/' + d.id, 'patch', {
                    revision: d.revision,
                    doctor_name: author,
                    registration: reg,
                    issued_on: date,
                    deadline: override || undefined,
                    lines: linePayload(lines),
                  }),
                'Paper prescription saved.',
              )
            }
          />
        </>
      ) : d.state === 'VERIFIED' ? (
        <>
          <T bold>{d.coverage}</T>
          {d.lines.map((l: Row) => (
            <Supply key={l.id} data={d} l={l} />
          ))}
          {d.lines.some((l: Row) => l.max > 0 && l.destination === 'HOME' && l.batches.length > 0) &&
            work.permissions.includes('medical.pos.operate') && (
              <Act
                kind="solid"
                label="Open populated bill"
                onPress={() => go('/billing/new?visitRx=' + d.id)}
              />
            )}
        </>
      ) : (
        <>
          {d.source === 'PAPER' && (
            <Line>
              <Act label="Edit transcription" onPress={() => edit(true)} />
              <Act
                label={file?.name || 'Attach image or PDF'}
                kind="outline"
                onPress={() => job.run(async () => select(await pick(['image/*', 'application/pdf'])))}
              />
            </Line>
          )}
          {needsReg && <Field label="Confirm registration with doctor" value={reg} onChange={setReg} />}
          {source.map((l, i) => (
            <Panel key={i}>
              <T bold>
                {l.name} · {l.quantity} {l.unit}
              </T>
              <T>{l.instructions}</T>
              <Product line={l} onPick={(p) => pickProduct((prev) => ({ ...prev, [i]: p }))} />
              <T muted>{products[i] ? 'Selected · ' + products[i]?.name : 'Unmatched · stays pending'}</T>
            </Panel>
          ))}
          <T muted>
            Unmatched medicines cannot be billed. Leave unclear instructions in draft until the doctor
            confirms them.
          </T>
          <Act
            label="Verify prescription"
            kind="solid"
            disabled={!d.customer || d.expired || !reg}
            onPress={verify}
            busy={job.pending}
          />
        </>
      )}
      <Problem error={job.error} />
    </>
  );
}
function Supply({ data: d, l }: { data: Row; l: Row }) {
  const [address, setAddress] = useState('');
  const [amount, set] = useState(''),
    [batch, choose] = useState<Row>(),
    [reason, decline] = useState(''),
    [product, match] = useState<Row | null>(null),
    job = useJob();
  const [key] = useState(() => randomUUID()),
    path = orders + '/' + d.id;
  return (
    <Panel>
      <T bold>
        {l.name} · {l.quantity} {l.unit}
      </T>
      <T>{l.instructions}</T>
      <T>
        {l.product || 'Unmatched'} · {l.dispensed_quantity || 0} supplied · {l.remaining} remaining ·{' '}
        {l.hold ? 'Waiting for doctor review' : human(l.destination)}
      </T>
      <ReviewLine path={path} revision={d.revision} l={l} />
      {!!l.remaining && !l.hold && !d.expired && !l.check?.blocked && (
        <>
          {!l.scale && (
            <>
              <T>Match a product with a compatible sale unit before supplying.</T>
              <Product line={l} onPick={match} />
              {product && (
                <Act
                  label={'Confirm ' + product.name}
                  busy={job.pending}
                  onPress={() =>
                    job.run(
                      () =>
                        write(path + '/match', 'post', {
                          line_id: l.id,
                          medicine_id: product.id,
                          revision: d.revision,
                        }),
                      'Product confirmed.',
                    )
                  }
                />
              )}
            </>
          )}
          {!!l.scale && (
            <T>
              {l.max} {l.sale_unit} eligible · {l.batches.length} available batches
            </T>
          )}
          {l.destination === 'HOME' && !!l.max && !l.reservation && (
            <>
              <Line>
                {l.batches.map((b: Row) => (
                  <Act
                    key={b.id}
                    label={'Hold lot ' + b.batch_number}
                    kind={batch?.id === b.id ? 'solid' : 'outline'}
                    onPress={() => choose(b)}
                  />
                ))}
              </Line>
              {batch && (
                <>
                  <Field label="Pickup units" number value={amount} onChange={set} />
                  <Act
                    label="Reserve for pickup"
                    busy={job.pending}
                    disabled={Number(amount) > l.max || !amount}
                    onPress={() =>
                      job.run(
                        () =>
                          write(path + '/reserve', 'post', {
                            revision: d.revision,
                            line: l.id,
                            batch: batch.id,
                            quantity: Number(amount),
                          }),
                        'Pickup reserved',
                      )
                    }
                  />
                </>
              )}
            </>
          )}
          {l.reservation && <T bold>Reserved for pickup · {l.reservation.quantity} units</T>}
          {l.destination === 'WARD' && !!l.max && (
            <>
              {l.batches.map((b: Row) => (
                <Act
                  key={b.id}
                  compact
                  kind={batch?.id === b.id ? 'solid' : 'outline'}
                  label={
                    b.batch_number +
                    ' · ' +
                    b.quantity_remaining +
                    ' in stock · ' +
                    String(b.expiry_date).slice(0, 10)
                  }
                  onPress={() => choose(b)}
                />
              ))}
              {batch && (
                <>
                  {l.h1 && <Field label="Prescriber address" value={address} onChange={setAddress} />}
                  <Field label={'Quantity to issue in ' + l.sale_unit} number value={amount} onChange={set} />
                  <Act
                    label="Issue to ward and charge stay"
                    busy={job.pending}
                    onPress={() =>
                      job.run(
                        () =>
                          write(path + '/ward-issues', 'post', {
                            key,
                            prescriber_address: address,
                            visit_prescription_line_id: l.id,
                            prescription_item_id: l.item_id,
                            expected_revision: d.revision,
                            medicine_id: l.matched_product_id,
                            batch_id: batch.id,
                            quantity: Number(amount),
                          }),
                        'Ward supply recorded.',
                      )
                    }
                  />
                </>
              )}
            </>
          )}
          <Field label="Reason if patient declines balance" value={reason} onChange={decline} />
          {reason.trim().length >= 2 && (
            <Act
              label={'Record patient decline · ' + l.remaining + ' ' + l.unit}
              kind="danger"
              busy={job.pending}
              onPress={() =>
                job.run(
                  () => write(path + '/decline', 'post', { line_id: l.id, revision: d.revision, reason }),
                  'Decline recorded.',
                )
              }
            />
          )}
        </>
      )}
      <Problem error={job.error} />
    </Panel>
  );
}
