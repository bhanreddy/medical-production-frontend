import { useCallback, useEffect, useRef, useState } from 'react';
import { api, msg } from '@/workspace/data';
import type { CartItem, PaymentMode } from '@/stores/cartStore';

export type DraftSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface BillDraftExtras {
  mode: 'RETAIL' | 'WHOLESALE';
  discount: string;
  unit: string;
  paymentMode: PaymentMode;
  tender: 'cash' | 'upi' | 'card';
  paid: string;
  addresses: Record<string, string>;
  priceOverrides: string[];
  selectedLineKey?: string | null;
  scrollOffset?: number;
  label?: string;
}

export interface ServerDraftSnapshot {
  id: string;
  draft_id: string;
  draft_version: number;
  customer_id: string | null;
  cart_snapshot: Array<{
    lineId?: string;
    medicine: string;
    batch: string;
    qty: number;
    freeQty?: number;
    unitType?: 'BASE' | 'STRIP' | 'BOX';
    packSize?: number;
    stripsPerBox?: number;
    customUnitPrice?: number | null;
    customRatePaise?: number | null;
    discountPct?: number;
    retailRate?: number | null;
    wholesaleRate?: number | null;
    wholesalePrice?: number | null;
    purchasePrice?: number | null;
    mrp?: number;
    maxQty?: number;
    gstRate?: number;
    batchNumber?: string;
    expiry?: string;
    product?: CartItem['product'];
  }>;
  customer_snapshot?: { id?: string | null; name?: string | null; phone?: string | null };
  totals_snapshot?: Partial<BillDraftExtras> & { amount?: number; rateFlaggedAt?: string };
}

export function buildDraftPayload({
  items,
  customerId,
  customerName,
  customerPhone,
  extras,
  expectedVersion,
}: {
  items: CartItem[];
  customerId: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  extras: BillDraftExtras;
  expectedVersion?: number;
}) {
  return {
    customer_id: customerId || null,
    cart_snapshot: items.map((i) => ({
      lineId: i.lineId,
      medicine: i.product.id,
      batch: i.batchId,
      qty: i.qty,
      ...(i.freeQty ? { freeQty: i.freeQty } : {}),
      ...(i.unitType && i.unitType !== 'BASE' ? { unitType: i.unitType } : {}),
      ...(i.packSize && i.packSize > 1 ? { packSize: i.packSize } : {}),
      ...(i.stripsPerBox && i.stripsPerBox > 1 ? { stripsPerBox: i.stripsPerBox } : {}),
      ...(i.customUnitPrice != null ? { customUnitPrice: i.customUnitPrice } : {}),
      ...(i.customRatePaise != null ? { customRatePaise: i.customRatePaise } : {}),
      ...(i.discountPct ? { discountPct: i.discountPct } : {}),
      ...(i.retailRate != null ? { retailRate: i.retailRate } : {}),
      ...(i.wholesaleRate != null ? { wholesaleRate: i.wholesaleRate } : {}),
      ...(i.wholesalePrice != null ? { wholesalePrice: i.wholesalePrice } : {}),
      ...(i.purchasePrice != null ? { purchasePrice: i.purchasePrice } : {}),
      mrp: i.mrp,
      maxQty: i.maxQty,
      gstRate: i.gstRate,
      batchNumber: i.batchNumber,
      expiry: i.expiry,
      product: i.product,
    })),
    customer_snapshot: customerId ? { id: customerId, name: customerName || null, phone: customerPhone || null } : {},
    totals_snapshot: extras,
    ...(expectedVersion != null ? { expected_version: expectedVersion } : {}),
  };
}

export function useBillDraft({
  draftId,
  enabled,
  initialVersion = 1,
  items,
  customerId,
  customerName,
  customerPhone,
  extras,
}: {
  draftId: string;
  enabled: boolean;
  initialVersion?: number;
  items: CartItem[];
  customerId: string | null;
  customerName?: string | null;
  customerPhone?: string | null;
  extras: BillDraftExtras;
}) {
  const [status, setStatus] = useState<DraftSaveStatus>(items.length > 0 || customerId ? 'saved' : 'idle');
  const [errorMessage, setErrorMessage] = useState('');
  const latestSeq = useRef(0);
  const versionRef = useRef(initialVersion);
  const mountedRef = useRef(true);
  const initialHashRef = useRef<string | null>(null);
  const inFlightRef = useRef(Promise.resolve());

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const body = buildDraftPayload({
    items,
    customerId,
    customerName,
    customerPhone,
    extras,
  });
  const signature = JSON.stringify(body);
  const hasContent = items.length > 0 || !!customerId || !!extras.discount.trim() || !!extras.paid.trim();

  if (initialHashRef.current === null) {
    initialHashRef.current = signature;
  }

  const saveNow = useCallback(
    async (payloadObj = body, sig = signature, allowEmptyDelete = !hasContent) => {
      if (!enabled) return;
      const reqSeq = ++latestSeq.current;
      const targetDraft = draftId;
      if (allowEmptyDelete) {
        if (mountedRef.current) {
          setStatus('idle');
          setErrorMessage('');
        }
        inFlightRef.current = inFlightRef.current.then(async () => {
          try {
            await api.delete('/pos/drafts/' + targetDraft);
          } catch {
            /* ignore deleting uncreated empty tab */
          }
        });
        return inFlightRef.current;
      }

      if (mountedRef.current) {
        setStatus('saving');
        setErrorMessage('');
      }

      const task = inFlightRef.current.then(async () => {
        if (reqSeq !== latestSeq.current) return;
        try {
          const res = await api.put(
            '/pos/drafts/' + targetDraft,
            { ...payloadObj, expected_version: versionRef.current },
            { 'axios-retry': { retries: 0 } },
          );
          if (res.data?.data?.draft_version) {
            versionRef.current = Number(res.data.data.draft_version);
          }
          // Ignore stale responses if newer edits occurred or draft switched.
          if (!mountedRef.current || reqSeq !== latestSeq.current || draftId !== targetDraft) return;
          setStatus('saved');
          setErrorMessage('');
        } catch (err: unknown) {
          if (!mountedRef.current || reqSeq !== latestSeq.current || draftId !== targetDraft) return;
          const code = (err as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error
            ?.code;
          if (code === 'STALE_DRAFT_VERSION') {
            try {
              const latest = await api.get('/pos/drafts');
              const match = (latest.data?.data || []).find((d: ServerDraftSnapshot) => d.draft_id === targetDraft);
              if (match?.draft_version) versionRef.current = Number(match.draft_version);
            } catch {
              /* fall through to retry status */
            }
          }
          setStatus('error');
          setErrorMessage(msg(err));
        }
      });
      inFlightRef.current = task.then(
        () => {},
        () => {},
      );
      return task;
    },
    [enabled, draftId, signature, hasContent],
  );

  useEffect(() => {
    if (!enabled) return;
    if (signature === initialHashRef.current && !hasContent) return;
    initialHashRef.current = '';
    const timer = setTimeout(() => {
      void saveNow(body, signature, !hasContent);
    }, 350);
    return () => clearTimeout(timer);
  }, [enabled, signature, hasContent, saveNow]);

  const discard = useCallback(async () => {
    latestSeq.current += 1;
    try {
      await api.delete('/pos/drafts/' + draftId);
    } catch {
      /* ignore */
    }
    if (mountedRef.current) {
      setStatus('idle');
      setErrorMessage('');
    }
  }, [draftId]);

  return {
    status,
    errorMessage,
    retry: () => void saveNow(body, signature, !hasContent),
    discard,
    setVersion: (v: number) => {
      versionRef.current = v;
    },
  };
}
