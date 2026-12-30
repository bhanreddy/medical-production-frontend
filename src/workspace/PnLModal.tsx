import React, { useEffect, useMemo, useState } from 'react';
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
  grow,
  useSpace,
} from './ui';
import { money } from './data';
import type { CartItem } from '@/stores/cartStore';
import {
  computeBillPnL,
  computeModeSwitchPreview,
  priceFromMarkupPct,
  priceFromTargetMarginPct,
  resolveItemRateForMode,
  toPaise,
  toRupees,
  type BillingUnitType,
  type PricingMode,
} from '@/lib/billCalculations';

type QuoteRow = Record<string, any>;

export function ProfitLossDialog({
  open,
  close,
  items,
  quoteRows,
  selectedKey,
  onSelectKey,
  billDiscountRupees,
  pricingMode,
  hasBlockedLoss,
  needsLossApproval,
  onApproveLoss,
  onApplyLine,
}: {
  open: boolean;
  close: () => void;
  items: CartItem[];
  quoteRows: QuoteRow[];
  selectedKey: string | null;
  onSelectKey: (key: string) => void;
  billDiscountRupees: number;
  pricingMode: PricingMode;
  hasBlockedLoss?: boolean;
  needsLossApproval?: boolean;
  onApproveLoss?: () => void;
  onApplyLine: (
    key: string,
    patch: {
      customUnitPrice: number | null;
      customRatePaise: number | null;
      discountPct: number;
      freeQty: number;
      unitType: BillingUnitType;
    },
  ) => void;
}) {
  const { c } = useSpace();
  const activeIdx = Math.max(
    0,
    items.findIndex((i) => (i.cartKey ?? i.batchId) === selectedKey),
  );
  const activeItem = items[activeIdx];
  const activeKey = activeItem ? (activeItem.cartKey ?? activeItem.batchId) : '';
  const activeQuote = quoteRows[activeIdx];

  const [rateText, setRateText] = useState('');
  const [discText, setDiscText] = useState('0');
  const [freeText, setFreeText] = useState('0');
  const [unitType, setUnitType] = useState<BillingUnitType>('BASE');
  const [helperKind, setHelperKind] = useState<'MARKUP' | 'MARGIN'>('MARKUP');
  const [helperPct, setHelperPct] = useState('');
  const [helperError, setHelperError] = useState('');

  useEffect(() => {
    if (!open || !activeItem) return;
    const baseRate =
      activeItem.customUnitPrice != null
        ? activeItem.customUnitPrice
        : activeQuote
          ? activeQuote.gross / 100 / Math.max(1, activeItem.qty)
          : resolveItemRateForMode(
              {
                cartKey: activeKey,
                quantity: activeItem.qty,
                mrp: activeItem.mrp,
                retailRate: activeItem.retailRate,
                wholesaleRate: activeItem.wholesaleRate,
                wholesale: activeItem.wholesalePrice,
                packSize: activeItem.packSize,
                discountPct: activeItem.discountPct,
                customUnitPrice: activeItem.customUnitPrice,
              },
              pricingMode,
            );
    setRateText(baseRate > 0 ? String(Number(baseRate.toFixed(2))) : '');
    setDiscText(String(activeItem.discountPct || 0));
    setFreeText(String(activeItem.freeQty || 0));
    setUnitType(activeItem.unitType || 'BASE');
    setHelperPct('');
    setHelperError('');
  }, [open, activeKey]);

  const parsedRate = Number(rateText);
  const parsedDisc = Math.min(100, Math.max(0, Number(discText) || 0));
  const parsedFree = Math.max(0, Math.trunc(Number(freeText) || 0));
  const validRate = rateText.trim() !== '' && Number.isFinite(parsedRate) && parsedRate >= 0;

  const billSim = useMemo(() => {
    if (!items.length) return null;
    const inputs = items.map((item, idx) => {
      const k = item.cartKey ?? item.batchId;
      const qr = quoteRows[idx];
      const isSelected = k === activeKey;
      const paidQty = item.qty;
      const freeQty = isSelected ? parsedFree : item.freeQty || 0;
      const discPct = isSelected ? parsedDisc : item.discountPct || 0;
      const grossPaise = isSelected && validRate
        ? Math.round(parsedRate * paidQty * 100)
        : qr
          ? Number(qr.gross)
          : toPaise((item.customUnitPrice ?? item.mrp) * paidQty);

      let unitCostPaise: number | null = null;
      if (qr && qr.costAvailable === false) {
        unitCostPaise = null;
      } else if (qr && qr.cost != null && (qr.issuedQuantity ?? item.qty) > 0) {
        unitCostPaise = Number(qr.cost) / Number(qr.issuedQuantity ?? item.qty);
      } else if (item.purchasePrice != null && item.purchasePrice > 0) {
        unitCostPaise = toPaise(item.purchasePrice);
      }
      const totalCostPaise =
        unitCostPaise != null ? Math.round(unitCostPaise * (paidQty + freeQty)) : null;

      return {
        id: item.lineId || `${item.batchId}:${idx}`,
        paidQuantity: paidQty,
        freeQuantity: freeQty,
        grossPaise,
        lineDiscountPct: discPct,
        gstRate: item.gstRate,
        costPaise: totalCostPaise,
        floorPaise: qr?.floorPaise ?? null,
        priceIncludesTax: true,
      };
    });
    return computeBillPnL(inputs, toPaise(billDiscountRupees), true);
  }, [items, quoteRows, activeKey, parsedRate, validRate, parsedDisc, parsedFree, billDiscountRupees]);

  const simLine = billSim?.lines[activeIdx];
  const unitCostPaise =
    simLine && simLine.costAvailable && simLine.costPaise != null && simLine.issuedQuantity > 0
      ? Math.round(simLine.costPaise / simLine.issuedQuantity)
      : null;

  const applyHelperPreview = () => {
    setHelperError('');
    const pct = Number(helperPct);
    if (helperPct.trim() === '' || !Number.isFinite(pct)) {
      setHelperError('Enter a percentage.');
      return;
    }
    try {
      const targetUnitPaise =
        helperKind === 'MARKUP'
          ? priceFromMarkupPct(unitCostPaise, pct)
          : priceFromTargetMarginPct(unitCostPaise, pct);
      // Include GST on top of net cost-derived rate if line has GST > 0
      const gst = activeItem?.gstRate || 0;
      const inclGstPaise = Math.round((targetUnitPaise * (100 + gst)) / 100);
      setRateText(String(toRupees(inclGstPaise).toFixed(2)));
      setDiscText('0');
    } catch (e) {
      setHelperError(e instanceof Error ? e.message : 'Unable to compute price.');
    }
  };

  if (!open) return null;

  return (
    <Dialog
      title="Profit & loss analysis · F6"
      maxWidth={680}
      open={open}
      close={close}
      footer={
        activeItem ? (
          <Line style={{ justifyContent: 'space-between', flex: 1, flexWrap: 'wrap', gap: 8 }}>
            <Line style={{ gap: 8 }}>
              <Act label="Close" kind="outline" onPress={close} />
              {hasBlockedLoss && needsLossApproval && onApproveLoss && (
                <Act label="Approve loss sale" kind="danger" onPress={onApproveLoss} />
              )}
            </Line>
            <Act
              label="Apply to line"
              disabled={!validRate}
              onPress={() => {
                onApplyLine(activeKey, {
                  customUnitPrice: validRate ? Number(parsedRate.toFixed(2)) : null,
                  customRatePaise: null,
                  discountPct: parsedDisc,
                  freeQty: parsedFree,
                  unitType,
                });
                close();
              }}
            />
          </Line>
        ) : undefined
      }
    >
      {!activeItem ? (
        <T muted>Add an item to the bill to inspect profit and loss.</T>
      ) : (
        <Col style={{ gap: 12 }}>
          {items.length > 1 && (
            <Line style={{ gap: 6, flexWrap: 'wrap' }}>
              {items.map((it) => {
                const k = it.cartKey ?? it.batchId;
                return (
                  <Act
                    key={k}
                    compact
                    kind={k === activeKey ? 'solid' : 'outline'}
                    label={it.product.name}
                    onPress={() => onSelectKey(k)}
                  />
                );
              })}
            </Line>
          )}

          <Panel>
            <Line style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
              <Col style={{ gap: 2 }}>
                <T bold size={15}>
                  {activeItem.product.name}
                </T>
                <T size={12} muted>
                  Batch {activeItem.batchNumber || '—'} · Paid qty {activeItem.qty}
                  {parsedFree > 0 ? ` + ${parsedFree} free outgoing` : ''} · GST {activeItem.gstRate}%
                </T>
              </Col>
              {simLine && !simLine.costAvailable ? (
                <Badge>Cost unavailable</Badge>
              ) : simLine?.isLoss ? (
                <Badge tone="danger">
                  Loss {money(simLine.lossPerUnitPaise / 100)}/unit · Loss {money(simLine.lossPaise / 100)}
                </Badge>
              ) : simLine?.belowFloor ? (
                <Badge tone="warning">Below floor {money(simLine.belowFloorPaise / 100)}</Badge>
              ) : simLine?.isBreakEven ? (
                <Badge>Break-even</Badge>
              ) : simLine ? (
                <Badge tone="success">
                  Profit {money((simLine.profitPaise || 0) / 100)}
                </Badge>
              ) : null}
            </Line>

            <Line style={{ gap: 10, flexWrap: 'wrap', marginTop: 6 }}>
              <Field
                label="Rate / unit (₹)"
                style={{ width: 130 }}
                number
                value={rateText}
                onChange={setRateText}
              />
              <Field
                label="Line discount %"
                style={{ width: 120 }}
                number
                value={discText}
                onChange={setDiscText}
              />
              <Field
                label="Free outgoing qty"
                style={{ width: 130 }}
                number
                value={freeText}
                onChange={setFreeText}
              />
            </Line>

            {simLine && (
              <Col style={{ gap: 4, marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderColor: c.border }}>
                <Line style={{ justifyContent: 'space-between' }}>
                  <T size={12} muted>
                    Net line total (after discounts)
                  </T>
                  <T size={12} bold>
                    {money(simLine.totalPaise / 100)} (ex-GST {money(simLine.netExTaxPaise / 100)})
                  </T>
                </Line>
                <Line style={{ justifyContent: 'space-between' }}>
                  <T size={12} muted>
                    Issued FIFO / landed cost ({simLine.issuedQuantity} units)
                  </T>
                  <T size={12} bold>
                    {simLine.costAvailable && simLine.costPaise != null
                      ? money(simLine.costPaise / 100)
                      : 'Cost unavailable'}
                  </T>
                </Line>
                <Line style={{ justifyContent: 'space-between' }}>
                  <T size={12} muted>
                    Minimum floor · Break-even rate
                  </T>
                  <T size={12}>
                    {simLine.floorPaise != null ? money(simLine.floorPaise / 100) : 'No floor'} ·{' '}
                    {simLine.breakEvenUnitPaise != null
                      ? money(simLine.breakEvenUnitPaise / 100) + '/unit'
                      : 'Cost unavailable'}
                  </T>
                </Line>
                <Line style={{ justifyContent: 'space-between' }}>
                  <T size={12} muted>
                    Safe discount left (all discounts)
                  </T>
                  <T size={12}>
                    {simLine.remainingSafeDiscountPct != null
                      ? `${simLine.remainingSafeDiscountPct}% of rate`
                      : 'Unavailable'}
                  </T>
                </Line>
                <Line style={{ justifyContent: 'space-between' }}>
                  <T size={12} muted>
                    Line profit & margin
                  </T>
                  <T size={12} bold color={simLine.isLoss ? c.danger : undefined}>
                    {!simLine.costAvailable
                      ? 'Cost unavailable'
                      : `${money((simLine.profitPaise || 0) / 100)} · ${
                          simLine.marginPct != null ? simLine.marginPct + '%' : 'Margin unavailable'
                        }`}
                  </T>
                </Line>
              </Col>
            )}

            <Col style={{ gap: 6, marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderColor: c.border }}>
              <T size={12} bold>
                Pricing helper (preview only)
              </T>
              <Line style={{ gap: 6, alignItems: 'flex-end', flexWrap: 'wrap' }}>
                <Act
                  compact
                  kind={helperKind === 'MARKUP' ? 'solid' : 'outline'}
                  label="Markup %"
                  onPress={() => {
                    setHelperKind('MARKUP');
                    setHelperError('');
                  }}
                />
                <Act
                  compact
                  kind={helperKind === 'MARGIN' ? 'solid' : 'outline'}
                  label="Target margin %"
                  onPress={() => {
                    setHelperKind('MARGIN');
                    setHelperError('');
                  }}
                />
                <Field
                  label={helperKind === 'MARKUP' ? 'Markup % on cost' : 'Target margin % (< 100)'}
                  style={{ width: 150 }}
                  number
                  value={helperPct}
                  onChange={setHelperPct}
                  placeholder="e.g. 25"
                />
                <Act compact kind="soft" label="Preview price" onPress={applyHelperPreview} />
              </Line>
              <Problem error={helperError} />
            </Col>
          </Panel>

          {billSim && (
            <Panel>
              <Line style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap' }}>
                <Col style={{ gap: 2 }}>
                  <T bold>Whole bill summary (simulated)</T>
                  <T size={12} muted>
                    Bill total {money(billSim.totalPaise / 100)} · Ex-GST {money(billSim.netExTaxPaise / 100)}
                  </T>
                </Col>
                <Col style={{ alignItems: 'flex-end', gap: 4 }}>
                  <T bold color={(billSim.billProfitPaise ?? 0) < 0 ? c.danger : c.primary}>
                    {billSim.billProfitPaise != null
                      ? `Bill profit ${money(billSim.billProfitPaise / 100)}`
                      : 'Cost unavailable'}
                  </T>
                  <Line style={{ gap: 6 }}>
                    {billSim.lossLineCount > 0 && (
                      <Badge tone="danger">
                        {billSim.lossLineCount} loss-making {billSim.lossLineCount === 1 ? 'line' : 'lines'}
                      </Badge>
                    )}
                    {billSim.belowFloorCount > 0 && (
                      <Badge tone="warning">{billSim.belowFloorCount} below floor</Badge>
                    )}
                    {billSim.costUnavailableCount > 0 && (
                      <Badge>{billSim.costUnavailableCount} cost unavailable</Badge>
                    )}
                  </Line>
                </Col>
              </Line>
            </Panel>
          )}
        </Col>
      )}
    </Dialog>
  );
}

export function PricingModeSwitchDialog({
  open,
  close,
  currentMode,
  targetMode,
  customerName,
  items,
  onConfirm,
}: {
  open: boolean;
  close: () => void;
  currentMode: PricingMode;
  targetMode: PricingMode;
  customerName?: string | null;
  items: CartItem[];
  onConfirm: (overwriteManualOverrides: boolean) => void;
}) {
  const [overwriteManual, setOverwriteManual] = useState(false);

  useEffect(() => {
    if (open) setOverwriteManual(false);
  }, [open, targetMode]);

  const preview = useMemo(
    () =>
      computeModeSwitchPreview(
        items.map((i) => ({
          cartKey: i.cartKey ?? i.batchId,
          quantity: i.qty,
          mrp: i.mrp,
          retailRate: i.retailRate,
          wholesaleRate: i.wholesaleRate,
          wholesale: i.wholesalePrice,
          packSize: i.packSize,
          discountPct: i.discountPct,
          customUnitPrice: i.customUnitPrice,
        })),
        currentMode,
        targetMode,
        overwriteManual,
      ),
    [items, currentMode, targetMode, overwriteManual],
  );

  if (!open) return null;

  return (
    <Dialog
      title="Switch pricing mode?"
      maxWidth={460}
      open={open}
      close={close}
      footer={
        <Line style={{ justifyContent: 'flex-end', gap: 8, flex: 1 }}>
          <Act label="Cancel" kind="outline" onPress={close} />
          <Act
            label={`Switch to ${targetMode === 'WHOLESALE' ? 'Wholesale' : 'Retail'}`}
            onPress={() => onConfirm(overwriteManual)}
          />
        </Line>
      }
    >
      <Col style={{ gap: 10 }}>
        <T size={13}>
          {customerName
            ? `${customerName} defaults to ${targetMode === 'WHOLESALE' ? 'Wholesale' : 'Retail'} pricing.`
            : `Switch active bill from ${currentMode === 'WHOLESALE' ? 'Wholesale' : 'Retail'} to ${
                targetMode === 'WHOLESALE' ? 'Wholesale' : 'Retail'
              }?`}
        </T>
        <Panel>
          <Line style={{ justifyContent: 'space-between' }}>
            <T muted>Current total</T>
            <T bold>{money(preview.oldTotalPaise / 100)}</T>
          </Line>
          <Line style={{ justifyContent: 'space-between', marginTop: 4 }}>
            <T muted>New total</T>
            <T bold>{money(preview.newTotalPaise / 100)}</T>
          </Line>
        </Panel>
        {preview.manualOverrideCount > 0 && (
          <Act
            kind={overwriteManual ? 'soft' : 'outline'}
            label={
              overwriteManual
                ? `✓ Overwriting ${preview.manualOverrideCount} manual override${preview.manualOverrideCount === 1 ? '' : 's'}`
                : `Keep ${preview.manualOverrideCount} manual override${preview.manualOverrideCount === 1 ? '' : 's'} (tap to overwrite)`
            }
            onPress={() => setOverwriteManual((v) => !v)}
          />
        )}
      </Col>
    </Dialog>
  );
}
