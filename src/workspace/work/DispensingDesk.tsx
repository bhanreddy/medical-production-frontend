import React, { useState } from 'react';
import { Act, Field, Panel, T, Line, Problem } from '../ui';
import { api, type Row, useJob } from '../data';
import { useResource, write } from '../owner/api';
import { pick } from '../files';

export function Transcribe({ path, add }: { path: string; add: (name: string) => void }) {
  const job = useJob(),
    [rows, set] = useState<string[]>([]);
  return (
    <Panel>
      <T bold>Read paper prescription</T>
      <T muted>
        Check each suggestion against the original. Enter quantity and instructions manually. Attach the
        original separately at verification.
      </T>
      <Act
        label="Scan draft"
        busy={job.pending}
        onPress={() =>
          job.run(async () => {
            const file = await pick(['image/png', 'image/jpeg', 'application/pdf']);
            if (!file) return;
            set([]);
            const form = new FormData();
            form.append(
              'file',
              file.file ?? ({ uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob),
            );
            set(
              (
                await api.post(path + '/scan', form, {
                  headers: { 'Content-Type': 'multipart/form-data' },
                  timeout: 65000,
                })
              ).data.data,
            );
          })
        }
      />
      {rows.map((r, i) => (
        <Line key={i}>
          <T>{r}</T>
          <Act
            compact
            label="Use as draft"
            onPress={() => {
              add(r);
              set(rows.filter((_, n) => n !== i));
            }}
          />
        </Line>
      ))}
      <Problem error={job.error} />
    </Panel>
  );
}
export function ReviewLine({ path, l, revision }: { path: string; l: Row; revision: number }) {
  const [note, set] = useState(''),
    job = useJob(),
    c = l.check,
    q = c?.question;
  if (!c || !l.remaining) return null;
  function action(label: string, action: string) {
    return (
      <Act
        label={label}
        disabled={note.trim().length < 3}
        busy={job.pending}
        onPress={() =>
          job.run(
            () =>
              write(path + '/check', 'post', {
                action,
                revision,
                line: l.id,
                reason: note,
                fingerprint: c.fingerprint,
              }),
            'Prescription updated',
          )
        }
      />
    );
  }
  return (
    <>
      {c.warnings.map((s: string, i: number) => (
        <T bold key={i}>
          {s}
        </T>
      ))}
      {c.review && (
        <T>
          Reviewed · {c.review.actor.slice(-8)} · {c.review.reason}
        </T>
      )}
      {c.hard && (
        <T bold>Supply blocked. Review with the prescriber. Acknowledgement cannot release this warning.</T>
      )}
      {q && (
        <T bold>
          {q.question} · {q.answer || 'Waiting for prescriber'}
        </T>
      )}
      {(!q || q.answer || !!c.warnings.length) && (
        <>
          <Field label="Question or review note" value={note} onChange={set} />
          <Line>
            {!q && action('Ask prescriber', 'ASK')}
            {q?.answer && action('Accept clarification', 'ACCEPT')}
            {!!c.warnings.length && !c.review && action('Record safety review', 'REVIEW')}
          </Line>
        </>
      )}
      <Problem error={job.error} />
    </>
  );
}
export function Sharing({ path, d }: { path: string; d: Row }) {
  const [open, show] = useState(false),
    [evidence, set] = useState(''),
    [days, change] = useState('1'),
    job = useJob();
  const access = useResource(path + '/access', undefined, open, 15000);
  return (
    <Panel>
      <Act label="Consent and access history" kind="outline" onPress={() => show(!open)} />
      {open && (
        <>
          <T>
            Allow {d.doctor_name} to view this customer's last 30 days of purchases and returns from this
            store for this visit. Verify identity and record explicit patient consent.
          </T>
          {access.data?.active ? (
            <>
              <T>Shared until {new Date(access.data.active.expires_at).toLocaleString()}</T>
              <Act
                label="Revoke sharing"
                onPress={() =>
                  job.run(
                    () => write(path + '/share', 'post', { revision: d.revision, action: 'REVOKE' }),
                    'Sharing revoked',
                  )
                }
              />
            </>
          ) : (
            <>
              <Field label="Consent reference" value={evidence} onChange={set} />
              <Field label="Access days (1–30)" number value={days} onChange={change} />
              <Act
                label="Confirm consent and share"
                disabled={evidence.trim().length < 3 || !d.customer}
                busy={job.pending}
                onPress={() =>
                  job.run(
                    () =>
                      write(path + '/share', 'post', {
                        revision: d.revision,
                        action: 'GRANT',
                        days: Number(days),
                        evidence,
                        confirmed: true,
                      }),
                    'Sharing enabled',
                  )
                }
              />
            </>
          )}
          <T bold>Latest prescription access</T>
          {access.data?.events.map((e: Row, i: number) => (
            <T key={i}>
              {new Date(e.occurred_at).toLocaleString()} · {e.full_name || e.actor.slice(-8)} · {e.action}
            </T>
          ))}
          <Problem error={job.error || access.error} />
        </>
      )}
    </Panel>
  );
}
export function PrescriberInbox({ path }: { path: string }) {
  const job = useJob(),
    [answers, set] = useState<Row>({}),
    [history, view] = useState<Row[]>();
  const q = useResource<Row[]>(path + '/questions', undefined, true, 15000);
  React.useEffect(() => {
    if (history) {
      const id = setTimeout(() => view(undefined), 60000);
      return () => clearTimeout(id);
    }
  }, [history]);
  return (
    <>
      {q.data?.map((r) => (
        <Panel key={r.id}>
          <T bold>
            {r.name} · {r.question}
          </T>
          {r.answer ? (
            <T>Sent · {r.answer}</T>
          ) : (
            <>
              <T muted>Clarify the original instructions only. A change requires a new prescription.</T>
              <Field
                label="Prescriber reply"
                value={answers[r.id] || ''}
                onChange={(v) => set({ ...answers, [r.id]: v })}
              />
              <Act
                label="Send clarification"
                busy={job.pending}
                onPress={() =>
                  job.run(
                    () => write(path + '/answer', 'post', { question: r.id, answer: answers[r.id] }),
                    'Clarification sent',
                  )
                }
              />
            </>
          )}
        </Panel>
      ))}
      <Line>
        <Act label="Refresh pharmacy questions" kind="outline" onPress={() => void q.refetch()} />
        <Act
          label="View consented pharmacy history"
          kind="outline"
          onPress={() =>
            job.run(async () => {
              view(undefined);
              view((await api.post(path + '/exchange', {})).data.data);
            })
          }
        />
      </Line>
      {history && (
        <Panel>
          <T bold>Past 30 days · store purchases and returns</T>
          {history.map((r, i) => (
            <T key={i}>
              {String(r.created_at).slice(0, 10)} · {r.name} · {r.is_return ? 'Return' : 'Sale'} {r.quantity}
            </T>
          ))}
          <Act label="Hide history" onPress={() => view(undefined)} />
        </Panel>
      )}
      <Problem error={job.error || q.error} />
    </>
  );
}
