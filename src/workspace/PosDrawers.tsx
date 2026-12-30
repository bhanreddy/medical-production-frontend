import React, { useEffect, useState } from 'react';
import { router } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Act,
  Badge,
  Col,
  Dialog,
  Field,
  Line,
  Panel,
  Problem,
  T,
  useSpace,
} from './ui';
import { api, money, msg, notify, type Row } from './data';
import { useProductSearch } from '@/hooks/useProductSearch';
import type { CartItem } from '@/stores/cartStore';
import { convertToBaseQuantity, type PricingMode } from '@/lib/billCalculations';

const ADJUST_REASONS: Array<{ code: string; label: string }> = [
  { code: 'COUNT_CORRECTION', label: 'Count correction' },
  { code: 'DAMAGE', label: 'Damaged' },
  { code: 'EXPIRY_WRITE_OFF', label: 'Expired write-off' },
  { code: 'FOUND_STOCK', label: 'Found stock' },
  { code: 'OTHER', label: 'Other' },
];

export function BatchPriceDrawer({
  open,
  close,
  draftId,
  item,
  pricingMode,
  onApplyThisBillOnly,
  onSavedBatchRates,
}: {
  open: boolean;
  close: () => void;
  draftId: string;
  item: CartItem | null;
  pricingMode: PricingMode;
  onApplyThisBillOnly: (key: string, unitPrice: number) => void;
  onSavedBatchRates: (res: {
    key: string;
    batchId: string;
    updateCurrentLine: boolean;
    retailUnitPrice: number | null;
    wholesaleUnitPrice: number | null;
    packSize: number;
    flaggedCount: number;
  }) => void;
}) {
  const { c } = useSpace();
  const qc = useQueryClient();
  const batchId = item?.batchId || '';
  const lineKey = item ? (item.cartKey ?? item.batchId) : '';

  const q = useQuery({
    queryKey: ['counter-batch-detail', batchId],
    enabled: open && !!batchId,
    gcTime: 0,
    staleTime: 0,
    queryFn: async () => (await api.get('/counter/batch/' + batchId)).data.data as Row,
  });

  const data = q.data;
  const pack = Math.max(1, Number(data?.pricing?.pack || data?.pack || item?.packSize || 1));

  const [mrpText, setMrpText] = useState('');
  const [retailText, setRetailText] = useState('');
  const [wholesaleText, setWholesaleText] = useState('');
  const [floorText, setFloorText] = useState('');
  const [reason, setReason] = useState('Counter rate update');
  const [updateCurrentLine, setUpdateCurrentLine] = useState(false);
  const [billOnlyText, setBillOnlyText] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (!open || !data) return;
    const stripMrp =
      data.pricing?.strip_mrp != null
        ? Number(data.pricing.strip_mrp) / 100
        : Number(data.mrp || 0) * pack;
    const ret =
      data.pricing?.retail_rate != null
        ? Number(data.pricing.retail_rate)
        : stripMrp;
    const wh =
      data.pricing?.wholesale_rate != null
        ? Number(data.pricing.wholesale_rate)
        : '';
    const fl =
      data.pricing?.min_price_paise != null
        ? Number(data.pricing.min_price_paise) / 100
        : '';

    setMrpText(stripMrp > 0 ? stripMrp.toFixed(2) : '');
    setRetailText(ret > 0 ? ret.toFixed(2) : '');
    setWholesaleText(wh !== '' ? Number(wh).toFixed(2) : '');
    setFloorText(fl !== '' ? Number(fl).toFixed(2) : '');
    setUpdateCurrentLine(false);
    setBillOnlyText(
      String(
        Number(
          (item?.customUnitPrice ??
            (pricingMode === 'WHOLESALE' && wh !== '' ? Number(wh) / pack : ret / pack)).toFixed(2),
        ),
      ),
    );
    setErr('');
    setInfo('');
  }, [open, data?.id, data?.pricing?.revision]);

  const handleBillOnly = () => {
    setErr('');
    const parsed = Number(billOnlyText);
    if (!item || !Number.isFinite(parsed) || parsed <= 0) {
      setErr('Enter a positive rate per base unit for this bill.');
      return;
    }
    onApplyThisBillOnly(lineKey, Number(parsed.toFixed(2)));
    close();
  };

  const handleSaveBatch = async () => {
    if (!data || !item) return;
    setErr('');
    setInfo('');
    const mrpVal = Number(mrpText);
    const retailVal = retailText.trim() ? Number(retailText) : null;
    const wholesaleVal = wholesaleText.trim() ? Number(wholesaleText) : null;
    const floorVal = floorText.trim() ? Math.round(Number(floorText) * 100) : null;
    if (!Number.isFinite(mrpVal) || mrpVal <= 0) {
      setErr('Enter a valid positive MRP.');
      return;
    }
    if (retailVal !== null && (!Number.isFinite(retailVal) || retailVal <= 0)) {
      setErr('Retail rate must be positive.');
      return;
    }
    if (wholesaleVal !== null && (!Number.isFinite(wholesaleVal) || wholesaleVal <= 0)) {
      setErr('Wholesale rate must be positive.');
      return;
    }
    if (floorVal !== null && (!Number.isFinite(floorVal) || floorVal < 0)) {
      setErr('Floor price cannot be negative.');
      return;
    }
    if (reason.trim().length < 3) {
      setErr('Enter a brief reason (3+ characters).');
      return;
    }
    setSaving(true);
    try {
      const res = (
        await api.post(
          '/counter/batch/' + batchId + '/rates',
          {
            mrp: mrpVal,
            retail_rate: retailVal,
            wholesale_rate: wholesaleVal,
            min_price_paise: floorVal,
            reason: reason.trim(),
            expected_version: Number(data.pricing?.revision ?? 0),
            current_draft_id: draftId,
          },
          { 'axios-retry': { retries: 0 } },
        )
      ).data.data as Row;

      const flaggedCount = Array.isArray(res.flagged_draft_ids) ? res.flagged_draft_ids.length : 0;
      await qc.invalidateQueries({ queryKey: ['bill-pricing'] });
      await qc.invalidateQueries({ queryKey: ['billing-product-search'] });
      onSavedBatchRates({
        key: lineKey,
        batchId,
        updateCurrentLine,
        retailUnitPrice: retailVal != null ? Number((retailVal / pack).toFixed(4)) : null,
        wholesaleUnitPrice: wholesaleVal != null ? Number((wholesaleVal / pack).toFixed(4)) : null,
        packSize: pack,
        flaggedCount,
      });
      if (flaggedCount > 0) {
        setInfo(`Saved batch rates; ${flaggedCount} other open draft${flaggedCount === 1 ? '' : 's'} flagged.`);
      } else {
        close();
      }
    } catch (e) {
      setErr(msg(e));
      if (String(msg(e)).toLowerCase().includes('changed')) {
        void q.refetch();
      }
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <Dialog
      drawer
      title="Batch pricing · F7"
      maxWidth={460}
      open={open}
      close={close}
    >
      {!item ? (
        <T muted>Select or add a medicine line first to manage its pricing.</T>
      ) : (
        <Col style={{ gap: 12 }}>
          <Panel>
            <T bold>{item.product.name}</T>
            <T size={12} muted>
              Batch {data?.batch || item.batchNumber} · Expiry {data?.expiry || item.expiry} · Pack {pack}
            </T>
            {data && (
              <T size={12} muted>
                Stock {data.quantity} units · Cost{' '}
                {data.cost != null ? money(Number(data.cost) * pack) + (pack > 1 ? '/strip' : '/unit') : 'Cost unavailable'}
              </T>
            )}
          </Panel>

          {q.isFetching && !data && <T muted>Loading batch pricing…</T>}
          <Problem error={err || (q.error ? msg(q.error) : '')} />
          {!!info && (
            <Panel>
              <Badge tone="primary">{info}</Badge>
            </Panel>
          )}

          <Panel>
            <T bold>This bill only</T>
            <T size={12} muted>
              Overrides only the selected line in the active bill without modifying saved batch rates or other drafts.
            </T>
            <Line style={{ gap: 8, alignItems: 'flex-end', marginTop: 6 }}>
              <Field
                label="Line unit rate (₹)"
                style={{ flex: 1 }}
                number
                value={billOnlyText}
                onChange={setBillOnlyText}
              />
              <Act label="Apply to bill" kind="outline" onPress={handleBillOnly} />
            </Line>
          </Panel>

          <Panel>
            <T bold>Save batch rates ({pack > 1 ? 'per strip' : 'per unit'})</T>
            <T size={12} muted>
              Updates saved batch rates for new quotes and flags other open drafts; completed historical invoices stay unchanged.
            </T>
            <Col style={{ gap: 8, marginTop: 6 }}>
              <Line style={{ gap: 8 }}>
                <Field
                  label={pack > 1 ? 'MRP / strip (₹)' : 'MRP / unit (₹)'}
                  style={{ flex: 1 }}
                  number
                  value={mrpText}
                  onChange={setMrpText}
                />
                <Field
                  label={pack > 1 ? 'Retail rate (₹)' : 'Retail / unit (₹)'}
                  style={{ flex: 1 }}
                  number
                  value={retailText}
                  onChange={setRetailText}
                />
              </Line>
              <Line style={{ gap: 8 }}>
                <Field
                  label={pack > 1 ? 'Wholesale rate (₹)' : 'Wholesale (₹)'}
                  style={{ flex: 1 }}
                  number
                  value={wholesaleText}
                  onChange={setWholesaleText}
                  placeholder="Optional"
                />
                <Field
                  label={pack > 1 ? 'Min floor (₹/strip)' : 'Min floor (₹)'}
                  style={{ flex: 1 }}
                  number
                  value={floorText}
                  onChange={setFloorText}
                  placeholder="Optional"
                />
              </Line>
              <Field label="Reason" value={reason} onChange={setReason} />
              <Act
                compact
                kind={updateCurrentLine ? 'soft' : 'outline'}
                label={
                  updateCurrentLine
                    ? '✓ Also update current bill line rate from saved rate'
                    : 'Opt-in: update current bill line rate after save'
                }
                onPress={() => setUpdateCurrentLine((v) => !v)}
              />
              <Act
                label="Save batch rates"
                busy={saving}
                disabled={!data}
                onPress={() => void handleSaveBatch()}
              />
            </Col>
          </Panel>
        </Col>
      )}
    </Dialog>
  );
}

export function StockAdjustDrawer({
  open,
  close,
  items,
  selectedKey,
  onAdjusted,
}: {
  open: boolean;
  close: () => void;
  items: CartItem[];
  selectedKey: string | null;
  onAdjusted: (res: { batchId: string; newQty: number }) => void;
}) {
  const { c } = useSpace();
  const qc = useQueryClient();

  const initialCartItem =
    items.find((i) => (i.cartKey ?? i.batchId) === selectedKey) || items[0] || null;
  const [batchId, setBatchId] = useState(initialCartItem?.batchId || '');
  const [label, setLabel] = useState(initialCartItem?.product.name || '');
  const [medSearch, setMedSearch] = useState('');
  const search = useProductSearch(medSearch);

  useEffect(() => {
    if (!open) return;
    const target = items.find((i) => (i.cartKey ?? i.batchId) === selectedKey) || items[0];
    if (target) {
      setBatchId(target.batchId);
      setLabel(target.product.name);
    } else {
      setBatchId('');
      setLabel('');
    }
    setMedSearch('');
    setDeltaText('-1');
    setUnitType('BASE');
    setReason('COUNT_CORRECTION');
    setNotes('');
    setOpeningCost('');
    setErr('');
    setSuccess('');
  }, [open, selectedKey]);

  const q = useQuery({
    queryKey: ['counter-batch-stock', batchId],
    enabled: open && !!batchId,
    gcTime: 0,
    staleTime: 0,
    queryFn: async () => (await api.get('/counter/batch/' + batchId)).data.data as Row,
  });

  const data = q.data;
  const pack = Math.max(1, Number(data?.pricing?.pack || data?.pack || 1));

  const [deltaText, setDeltaText] = useState('-1');
  const [unitType, setUnitType] = useState<'BASE' | 'STRIP' | 'BOX'>('BASE');
  const [reason, setReason] = useState('COUNT_CORRECTION');
  const [notes, setNotes] = useState('');
  const [openingCost, setOpeningCost] = useState('');
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState('');
  const [success, setSuccess] = useState('');

  const parsedDelta = Math.trunc(Number(deltaText) || 0);
  const baseDelta =
    parsedDelta === 0
      ? 0
      : (parsedDelta < 0 ? -1 : 1) * convertToBaseQuantity(Math.abs(parsedDelta), unitType, pack, 1);
  const projectedQty = data ? Number(data.quantity) + baseDelta : null;
  const needsOpeningCost = data != null && data.cost == null && baseDelta > 0;

  const submitAdjustment = async () => {
    if (!data || !batchId) return;
    setErr('');
    setSuccess('');
    if (parsedDelta === 0) {
      setErr('Enter a non-zero signed quantity adjustment (e.g. -1 or +5).');
      return;
    }
    if (projectedQty != null && projectedQty < 0) {
      setErr('Adjustment cannot push stock below zero.');
      return;
    }
    if (notes.trim().length < 3) {
      setErr('Enter adjustment notes (at least 3 characters).');
      return;
    }
    setSaving(true);
    try {
      const res = (
        await api.post(
          '/counter/stock/adjust',
          {
            batch_id: batchId,
            delta: parsedDelta,
            unit_type: unitType,
            reason,
            notes: notes.trim(),
            expected_version: Number(data.sync_version || 1),
            ...(needsOpeningCost && openingCost.trim() ? { opening_cost_per_strip: Number(openingCost) } : {}),
          },
          { 'axios-retry': { retries: 0 } },
        )
      ).data.data as Row;

      await qc.invalidateQueries({ queryKey: ['bill-pricing'] });
      await qc.invalidateQueries({ queryKey: ['billing-product-search'] });
      await q.refetch();
      onAdjusted({ batchId, newQty: Number(res.quantity_remaining) });
      setSuccess(`Stock adjusted to ${res.quantity_remaining} base units (v${res.sync_version}).`);
      setNotes('');
    } catch (e) {
      const message = msg(e);
      setErr(message);
      if (message.toLowerCase().includes('concurrent') || message.toLowerCase().includes('version')) {
        const refreshed = await q.refetch();
        if (refreshed.data) {
          setErr(
            `Stock changed while drawer was open (now ${refreshed.data.quantity} units, v${refreshed.data.sync_version}). Your cart is preserved — review and retry if needed.`,
          );
        }
      }
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <Dialog
      drawer
      title="Stock adjustment · F9"
      maxWidth={470}
      open={open}
      close={close}
    >
      <Col style={{ gap: 12 }}>
        <Panel>
          <Line style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <T size={12} muted style={{ flex: 1 }}>
              Quick count, damage, expiry & shelf adjustments. Supplier inward invoices belong in Purchases.
            </T>
            <Act
              compact
              kind="quiet"
              label="Purchases"
              onPress={() => {
                close();
                router.push('/purchases/new' as never);
              }}
            />
          </Line>
        </Panel>

        {items.length > 0 && (
          <Col style={{ gap: 4 }}>
            <T size={12} muted>
              Cart batches
            </T>
            <Line style={{ gap: 6, flexWrap: 'wrap' }}>
              {items.map((it) => (
                <Act
                  key={it.cartKey ?? it.batchId}
                  compact
                  kind={batchId === it.batchId ? 'solid' : 'outline'}
                  label={`${it.product.name} · ${it.batchNumber || it.batchId.slice(0, 6)}`}
                  onPress={() => {
                    setBatchId(it.batchId);
                    setLabel(it.product.name);
                    setErr('');
                    setSuccess('');
                  }}
                />
              ))}
            </Line>
          </Col>
        )}

        <Col style={{ gap: 4 }}>
          <Field
            label="Find another medicine batch"
            placeholder="Type medicine name…"
            value={medSearch}
            onChange={setMedSearch}
          />
          {medSearch.trim().length >= 2 &&
            search.results.slice(0, 4).map((r) => (
              <Panel key={r.product.id}>
                <T size={12} bold>
                  {r.product.name}
                </T>
                <Line style={{ gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                  {(r.batches || []).map((b) => (
                    <Act
                      key={b.id}
                      compact
                      kind={batchId === b.id ? 'solid' : 'outline'}
                      label={`${b.batch_number} · ${b.quantity_remaining} left`}
                      onPress={() => {
                        setBatchId(String(b.id || ''));
                        setLabel(r.product.name || '');
                        setMedSearch('');
                        setErr('');
                        setSuccess('');
                      }}
                    />
                  ))}
                </Line>
              </Panel>
            ))}
        </Col>

        {!batchId ? (
          <T muted>Select a cart batch or search a medicine to adjust stock.</T>
        ) : (
          <Col style={{ gap: 10 }}>
            <Panel>
              <T bold>{data?.name || label}</T>
              {data ? (
                <>
                  <T size={12} muted>
                    Batch {data.batch} · Expiry {data.expiry} · Pack {pack} · Version v{data.sync_version}
                  </T>
                  <Line style={{ gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                    <Badge tone="primary">On hand: {data.quantity} base</Badge>
                    {pack > 1 && <Badge>{Math.floor(data.quantity / pack)} strips + {data.quantity % pack}</Badge>}
                    {data.held > 0 && <Badge tone="warning">Held: {data.held}</Badge>}
                  </Line>
                </>
              ) : (
                <T muted size={12}>
                  Loading live batch stock…
                </T>
              )}
            </Panel>

            <Problem error={err} />
            {!!success && (
              <Panel>
                <Badge tone="success">{success}</Badge>
              </Panel>
            )}

            <Panel>
              <Col style={{ gap: 8 }}>
                <Line style={{ gap: 8, alignItems: 'flex-end' }}>
                  <Field
                    label="Signed delta (+/-)"
                    style={{ width: 130 }}
                    value={deltaText}
                    onChange={setDeltaText}
                    placeholder="-1 or +5"
                  />
                  <Act
                    compact
                    kind="outline"
                    label="-1"
                    onPress={() => setDeltaText(String((Math.trunc(Number(deltaText) || 0) || 0) - 1))}
                  />
                  <Act
                    compact
                    kind="outline"
                    label="+1"
                    onPress={() => setDeltaText(String((Math.trunc(Number(deltaText) || 0) || 0) + 1))}
                  />
                </Line>

                <Line style={{ gap: 6, flexWrap: 'wrap' }}>
                  {(pack > 1 ? (['BASE', 'STRIP'] as const) : (['BASE'] as const)).map((u) => (
                    <Act
                      key={u}
                      compact
                      kind={unitType === u ? 'solid' : 'outline'}
                      label={u === 'BASE' ? 'Base units' : `Strips (×${pack})`}
                      onPress={() => setUnitType(u)}
                    />
                  ))}
                </Line>

                {data && (
                  <T size={12} bold color={projectedQty != null && projectedQty < 0 ? c.danger : c.primary}>
                    Effect: {baseDelta >= 0 ? `+${baseDelta}` : baseDelta} base units → New stock {projectedQty}
                  </T>
                )}

                <T size={12} muted>
                  Reason
                </T>
                <Line style={{ gap: 6, flexWrap: 'wrap' }}>
                  {ADJUST_REASONS.map((rItem) => (
                    <Act
                      key={rItem.code}
                      compact
                      kind={reason === rItem.code ? 'solid' : 'outline'}
                      label={rItem.label}
                      onPress={() => setReason(rItem.code)}
                    />
                  ))}
                </Line>

                {needsOpeningCost && (
                  <Field
                    label={pack > 1 ? 'Cost / strip (₹, optional)' : 'Cost / unit (₹, optional)'}
                    number
                    value={openingCost}
                    onChange={setOpeningCost}
                  />
                )}

                <Field
                  label="Notes *"
                  placeholder="Why is shelf stock changing?"
                  value={notes}
                  onChange={setNotes}
                />

                <Act
                  label="Post stock adjustment"
                  busy={saving}
                  disabled={!data || parsedDelta === 0}
                  onPress={() => void submitAdjustment()}
                />
              </Col>
            </Panel>
          </Col>
        )}
      </Col>
    </Dialog>
  );
}
