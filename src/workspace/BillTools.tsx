import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useFocusEffect } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { randomUUID } from 'expo-crypto';
import { useQuery } from '@tanstack/react-query';
import { getApiBaseURL } from '@/api/client';
import { api, money, msg, notify, useJob, type Row } from './data';
import { Act, Dialog, Field, Line, Panel, Problem, T } from './ui';

export function useScreen() {
  const [counter] = useState(randomUUID),
    [link, setLink] = useState(''),
    [open, show] = useState(false);
  const job = useJob();
  // A slow preview must never arrive after a tab change or disconnect.
  const last = useRef(Promise.resolve());
  const send = useCallback(
    (action: string, lines?: Row[]) => {
      const post = last.current.then(() =>
        api.post(
          '/counter/screen',
          {
            counter,
            action,
            lines: lines?.map(({ name, quantity, total, list }) => ({ name, quantity, total, list })),
          },
          { 'axios-retry': { retries: 0 }, timeout: 5000 },
        ),
      );
      last.current = post.then(
        () => {},
        () => {},
      );
      return post;
    },
    [counter],
  );
  useFocusEffect(
    useCallback(() => {
      if (!link) return;
      const pulse = () => void send('pulse').catch(() => {});
      pulse();
      const timer = setInterval(pulse, 6000);
      return () => {
        clearInterval(timer);
        void send('disconnect').catch(() => {});
        setLink('');
        show(false);
      };
    }, [link, send]),
  );
  function clear() {
    if (link) void send('clear').catch(() => {});
  }
  const panel = (
    <>
      <Act
        label={link ? 'Display paired' : 'Customer display'}
        compact
        kind="outline"
        onPress={() => show(true)}
      />
      {open && (
        <Dialog title="Customer display" close={() => show(false)}>
          <T>
            Pair a customer tablet with the QR code or open the display on a second monitor. The link expires
            in 12 hours.
          </T>
          {link ? (
            <>
              <Panel style={{ alignItems: 'center', backgroundColor: 'white' }}>
                <QRCode size={192} value={link} />
              </Panel>
              {Platform.OS === 'web' && (
                <Act
                  label="Open second monitor"
                  onPress={() => window.open(link, '_blank', 'noopener,noreferrer')}
                />
              )}
              <Act
                kind="danger"
                label="Disconnect display"
                onPress={() =>
                  job.run(async () => {
                    await send('disconnect');
                    setLink('');
                    show(false);
                  })
                }
              />
            </>
          ) : (
            <Act
              label="Pair display"
              busy={job.pending}
              onPress={() =>
                job.run(async () => {
                  const { data } = await send('pair');
                  const base = getApiBaseURL();
                  setLink(
                    (base.startsWith('/') ? window.location.origin + base : base) +
                      '/counter/display#' +
                      data.data.token,
                  );
                })
              }
            />
          )}
          <Problem error={job.error} />
        </Dialog>
      )}
    </>
  );
  return { panel, counter, linked: !!link, clear, preview: (rows: Row[]) => send('preview', rows) };
}
export type Screen = ReturnType<typeof useScreen>;

export function useBillQuote(input: Row, enabled: boolean, initialOverrides: string[] = []) {
  const [override, toggle] = useState<string[]>(initialOverrides),
    [approval, approve] = useState<Row>(),
    [review, show] = useState(false),
    [allowLoss, setAllowLoss] = useState(false);
  const [resumed, resume] = useState<{ amount: number; key: string }>();
  const request = {
    ...input,
    allow_loss: allowLoss || undefined,
    items: input.items.map((i: Row) => ({ ...i, wholesale: override.includes(i.batch_id) })),
  };
  const q = useQuery({
    queryKey: ['bill-pricing', request],
    retry: false,
    gcTime: 0,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchInterval: 6000,
    enabled: enabled && request.items.length > 0,
    queryFn: async ({ signal }) => {
      const payload = (await api.post('/counter/quote', request, { signal })).data.data;
      return {
        lines: (payload.lines || []) as Row[],
        summary: (payload.summary || null) as Row | null,
      };
    },
  });
  const rows = q.data?.lines || [],
    summary = q.data?.summary || null,
    current = rows.reduce((s, i) => s + i.total, 0) / 100;
  const [confirmed, confirm] = useState<Row[]>([]);
  const changes = rows.flatMap((r, k) => {
    const prev = confirmed.find((x) => x.batch === r.batch);
    return prev && prev.version !== r.version
      ? [{ name: r.name, old: prev.total / 100, next: r.total / 100, k }]
      : [];
  });
  const sameCart = resumed?.key === JSON.stringify(input.items.map((i: Row) => [i.batch_id, i.quantity]));
  const changed = changes.length > 0 || (rows.length > 0 && sameCart && resumed?.amount !== current);
  useEffect(() => {
    if (!changed && q.data?.lines) {
      confirm(q.data.lines);
      resume(undefined);
    }
  }, [q.data, changed]);
  const items = request.items.map((i: Row, k: number) => ({ ...i, price_version: rows[k]?.version }));
  const signature = JSON.stringify({ ...request, allow_loss: undefined, items });
  useEffect(() => {
    if (approval && approval.signature !== signature) approve(undefined);
    if (override.some((id) => !input.items.some((i: Row) => i.batch_id === id)))
      toggle((current) => current.filter((id) => input.items.some((i: Row) => i.batch_id === id)));
  }, [signature, approval]);
  const approved =
    approval?.signature === signature && approval?.until > Date.now() ? approval.id : undefined;
  const hasBlocked = rows.some((r) => r.blocked);
  const needsWholesaleApproval = rows.some((r) => r.override) && !approved;
  const needsLossApproval = hasBlocked && !approved;
  const needsApproval = needsWholesaleApproval;
  const blocked = q.error
    ? msg(q.error)
    : !request.items.length
      ? ''
      : !rows.length
        ? 'Checking latest prices…'
        : changed
          ? 'Confirm updated prices.'
          : hasBlocked && !approved
            ? 'Below cost. Review or approve loss sale.'
            : needsWholesaleApproval
              ? 'Approve wholesale pricing.'
              : '';
  function reset() {
    confirm([]);
    toggle([]);
    approve(undefined);
    resume(undefined);
    setAllowLoss(false);
    show(false);
  }
  return {
    q,
    items,
    rows,
    summary,
    blocked,
    current,
    approved,
    allowLoss: Boolean(hasBlocked && approved && approval?.allowLoss),
    reset,
    restore: (prices: Row[] | undefined, amount: number, cart: Row[]) => {
      if (prices?.length) confirm(prices);
      else if (amount > 0) resume({ amount, key: JSON.stringify(cart.map((i) => [i.batch, i.qty])) });
    },
    overrides: override,
    changed,
    needsApproval,
    needsLossApproval,
    openLossApproval: () => {
      setAllowLoss(true);
      show(true);
    },
    switchRate: (id: string) => {
      approve(undefined);
      toggle((o) => (o.includes(id) ? o.filter((x) => x !== id) : [...o, id]));
    },
    panel: (
      <>
        {q.error && !!override.length && (
          <Act
            label="Restore automatic prices"
            kind="outline"
            onPress={() => {
              toggle([]);
              approve(undefined);
            }}
          />
        )}
        {changed && (
          <Panel>
            <T bold>Prices changed</T>
            {resumed != null && (
              <T>
                Parked bill {money(resumed.amount)} → {money(current)}
              </T>
            )}
            {changes.map((x) => (
              <T key={x.k}>
                {x.name} · {money(x.old)} → {money(x.next)}
              </T>
            ))}
            <Act
              label="Confirm updated prices"
              onPress={() => {
                confirm(rows);
                approve(undefined);
                resume(undefined);
              }}
            />
          </Panel>
        )}
        {(needsWholesaleApproval || needsLossApproval) && !changed && (
          <Line>
            {needsWholesaleApproval && (
              <Act
                label="Approve wholesale"
                kind="outline"
                onPress={() => {
                  setAllowLoss(hasBlocked);
                  show(true);
                }}
              />
            )}
            {needsLossApproval && (
              <Act
                label="Approve loss sale"
                kind="danger"
                onPress={() => {
                  setAllowLoss(true);
                  show(true);
                }}
              />
            )}
          </Line>
        )}
        {review && (
          <PinDialog
            title={hasBlocked && allowLoss ? 'Approve below-cost sale' : 'Approve wholesale'}
            close={() => show(false)}
            action="Approve"
            onSubmit={async (pin, reason) => {
              const { data } = await api.post(
                '/counter/quote',
                { ...request, allow_loss: allowLoss || hasBlocked, items, pin, reason },
                { 'axios-retry': { retries: 0 } },
              );
              approve({
                signature,
                id: data.data.approval,
                allowLoss: allowLoss || hasBlocked,
                until: Date.now() + 290000,
              });
              show(false);
            }}
          >
            {rows.map(
              (r, k) =>
                (r.override || r.blocked) && (
                  <T key={k} bold={!!r.blocked}>
                    {r.name} × {r.quantity} · {r.blocked ? 'Below cost · ' : ''}
                    {money(r.automatic / 100)} → {money(r.total / 100)}
                  </T>
                ),
            )}
          </PinDialog>
        )}
      </>
    ),
  };
}

function PinDialog({
  title,
  close,
  action,
  onSubmit,
  children,
}: {
  title: string;
  close: () => void;
  action: string;
  onSubmit: (pin: string, reason: string) => Promise<void>;
  children?: React.ReactNode;
}) {
  const [pin, set] = useState(''),
    [reason, note] = useState(''),
    job = useJob();
  return (
    <Dialog title={title} close={close}>
      {children}
      <Field label="Reason or verification reference" value={reason} onChange={note} />
      <Field label="Owner or supervisor PIN" secureTextEntry value={pin} onChange={set} maxLength={12} />
      <Problem error={job.error} />
      <Act
        label={action}
        disabled={reason.trim().length < 4 || pin.length < 4}
        busy={job.pending}
        onPress={() => job.run(() => onSubmit(pin, reason))}
      />
    </Dialog>
  );
}

export function PaymentReview({
  id,
  gateway,
  captured = false,
  refresh,
}: {
  id: string;
  gateway: boolean;
  captured?: boolean;
  refresh: () => Promise<unknown>;
}) {
  const [action, choose] = useState('');
  return (
    <>
      <Line>
        {!gateway && !captured && <Act label="Verify credit" onPress={() => choose('received')} />}
        {!captured && <Act kind="quiet" label="Confirm failed payment" onPress={() => choose('failed')} />}
        <Act kind="quiet" label="Confirm full refund" onPress={() => choose('refunded')} />
      </Line>
      {action && (
        <PinDialog
          title="Payment review"
          action={'Confirm ' + action}
          close={() => choose('')}
          onSubmit={async (pin, reason) => {
            await api.post(
              '/counter/payment-review',
              { id, action, pin, reason },
              { 'axios-retry': { retries: 0 } },
            );
            choose('');
            await refresh();
            notify('Payment review recorded.');
          }}
        >
          <T>
            Check the store account and record the provider reference. A failed or refunded payment releases
            stock. Never collect again while the status is uncertain.
          </T>
        </PinDialog>
      )}
    </>
  );
}
