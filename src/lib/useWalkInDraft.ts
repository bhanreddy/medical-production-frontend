import { useEffect, useRef, useState } from 'react';
import type { CartItem } from '@/stores/cartStore';
import { checkoutJournal } from './checkoutJournal';

// Never persist patient identity, prescriptions, tender, price or a ready-to-submit bill.
// Only the cart which wrote a snapshot may replace or remove it.
export function useWalkInDraft(slot: string, enabled: boolean, lines: CartItem[], anonymous: boolean) {
  const storage = slot + '.draft';
  const [ready, setReady] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const current = useRef<string | null>(null);
  const chain = useRef(Promise.resolve());
  const data =
    anonymous && lines.length && lines.length <= 16
      ? JSON.stringify(lines.map((i) => ({ medicine: i.product.id, batch: i.batchId, qty: i.qty })))
      : null;

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    checkoutJournal(storage).then(
      (value) => {
        if (!active) return;
        current.current = value;
        setSaved(value && !lines.length ? value : null);
        setReady(storage);
      },
      () => {
        if (active) setFailed(true);
      },
    );
    return () => {
      active = false;
    };
  }, [storage, enabled]);

  function write(value: string | null) {
    chain.current = chain.current
      .then(async () => {
        if (current.current === value) return;
        current.current = await checkoutJournal(storage, current.current, value);
      })
      .catch(() => setFailed(true));
    return chain.current;
  }

  useEffect(() => {
    if (enabled && ready === storage && !saved && !failed) void write(data);
  }, [enabled, storage, ready, saved, data, failed]);

  return {
    saved: enabled && ready === storage && !lines.length ? saved : null,
    tooLarge: enabled && anonymous && lines.length > 16,
    failed,
    restored: () => setSaved(null),
    clear: async () => {
      await write(null);
      setSaved(null);
    },
  };
}
