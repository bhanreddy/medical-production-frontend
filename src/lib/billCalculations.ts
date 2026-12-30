export type PricingMode = 'RETAIL' | 'WHOLESALE';
export type BillingUnitType = 'BASE' | 'STRIP' | 'BOX';

export function toPaise(rupees: number): number {
  return Math.round((Number(rupees) || 0) * 100);
}

export function toRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function portionPaise(
  total: number,
  start: number,
  size: number,
  denominator: number,
): number {
  if (!denominator || !size) return 0;
  const t = BigInt(Math.round(total));
  const d = BigInt(Math.round(denominator));
  const boundary = (n: number) => Number((t * BigInt(Math.round(n)) * 2n + d) / (d * 2n));
  return boundary(start + size) - boundary(start);
}

export function convertToBaseQuantity(
  quantity: number,
  unitType: BillingUnitType = 'BASE',
  packSize = 1,
  stripsPerBox = 1,
): number {
  const safeQty = Math.max(0, Math.trunc(quantity || 0));
  const safePack = Math.max(1, Math.trunc(packSize || 1));
  const safeBox = Math.max(1, Math.trunc(stripsPerBox || 1));
  if (unitType === 'STRIP') return safeQty * safePack;
  if (unitType === 'BOX') return safeQty * safePack * safeBox;
  return safeQty;
}

/**
 * Distribute a bill-level discount (paise) proportionally across eligible post-line-discount
 * amounts using largest-remainder rounding with a deterministic lexicographical line-ID tie-break.
 */
export function allocateBillDiscountLargestRemainder(
  lines: Array<{ id: string; eligiblePaise: number }>,
  billDiscountPaise: number,
): number[] {
  if (!lines.length || billDiscountPaise <= 0) return lines.map(() => 0);
  const eligible = lines.map((l) => Math.max(0, Math.trunc(l.eligiblePaise)));
  const totalEligible = eligible.reduce((s, v) => s + v, 0);
  if (totalEligible <= 0) return lines.map(() => 0);

  const capped = Math.min(Math.trunc(billDiscountPaise), totalEligible);
  const shares = new Array<number>(lines.length).fill(0);
  const remainders: Array<{ index: number; id: string; rem: bigint }> = [];
  const totalBig = BigInt(totalEligible);
  const discBig = BigInt(capped);
  let allocated = 0;

  for (let i = 0; i < eligible.length; i++) {
    if (eligible[i] <= 0) continue;
    const num = discBig * BigInt(eligible[i]);
    const floorShare = Number(num / totalBig);
    shares[i] = floorShare;
    allocated += floorShare;
    remainders.push({
      index: i,
      id: String(lines[i].id || i),
      rem: num % totalBig,
    });
  }

  const left = capped - allocated;
  if (left > 0 && remainders.length > 0) {
    remainders.sort((a, b) => {
      if (b.rem !== a.rem) return b.rem > a.rem ? 1 : -1;
      if (a.id !== b.id) return a.id < b.id ? -1 : 1;
      return a.index - b.index;
    });
    for (let k = 0; k < left; k++) {
      shares[remainders[k % remainders.length].index] += 1;
    }
  }
  return shares;
}

export function priceFromMarkupPct(costPaise: number | null, markupPct: number): number {
  if (costPaise == null || !Number.isFinite(costPaise) || costPaise < 0) {
    throw new Error('Cost is unavailable to compute markup price.');
  }
  if (!Number.isFinite(markupPct) || markupPct < 0) {
    throw new Error('Markup % must be 0 or higher.');
  }
  return Math.round((costPaise * (10000 + Math.round(markupPct * 100))) / 10000);
}

export function priceFromTargetMarginPct(costPaise: number | null, targetMarginPct: number): number {
  if (costPaise == null || !Number.isFinite(costPaise) || costPaise < 0) {
    throw new Error('Cost is unavailable to compute target margin price.');
  }
  if (!Number.isFinite(targetMarginPct) || targetMarginPct < 0 || targetMarginPct >= 100) {
    throw new Error('Target gross margin % must be at least 0 and strictly below 100%.');
  }
  const denomBps = 10000 - Math.round(targetMarginPct * 100);
  if (denomBps <= 0) {
    throw new Error('Target gross margin % must be strictly below 100%.');
  }
  return Math.round((costPaise * 10000) / denomBps);
}

export interface BillCalcLineInput {
  id: string;
  paidQuantity: number;
  freeQuantity?: number;
  grossPaise: number;
  lineDiscountPct?: number;
  gstRate: number;
  costPaise: number | null;
  floorPaise?: number | null;
  priceIncludesTax?: boolean;
}

export interface ComputedLinePnL {
  id: string;
  paidQuantity: number;
  freeQuantity: number;
  issuedQuantity: number;
  grossPaise: number;
  lineDiscountPaise: number;
  billDiscountSharePaise: number;
  totalPaise: number;
  netExTaxPaise: number;
  costPaise: number | null;
  costAvailable: boolean;
  profitPaise: number | null;
  marginPct: number | null;
  floorPaise: number | null;
  belowFloorPaise: number;
  belowFloor: boolean;
  isLoss: boolean;
  lossPaise: number;
  lossPerUnitPaise: number;
  isBreakEven: boolean;
  breakEvenTotalPaise: number | null;
  breakEvenUnitPaise: number | null;
  remainingSafeDiscountPct: number | null;
  headroomPct: number | null;
}

export function computeBillPnL(
  items: BillCalcLineInput[],
  billDiscountPaise = 0,
  priceIncludesTax = true,
): {
  lines: ComputedLinePnL[];
  totalPaise: number;
  netExTaxPaise: number;
  billProfitPaise: number | null;
  allCosted: boolean;
  lossLineCount: number;
  belowFloorCount: number;
  costUnavailableCount: number;
} {
  const preBill = items.map((item) => {
    const grossPaise = Math.max(0, Math.round(item.grossPaise));
    const discPct = Math.min(100, Math.max(0, Number(item.lineDiscountPct) || 0));
    const lineDiscountPaise = discPct > 0 ? Math.round((grossPaise * discPct) / 100) : 0;
    const afterLine = Math.max(0, grossPaise - lineDiscountPaise);
    return { item, grossPaise, lineDiscountPaise, afterLine };
  });

  const billShares = allocateBillDiscountLargestRemainder(
    preBill.map((x) => ({ id: x.item.id, eligiblePaise: x.afterLine })),
    Math.max(0, Math.round(billDiscountPaise)),
  );

  const lines: ComputedLinePnL[] = preBill.map(({ item, grossPaise, lineDiscountPaise, afterLine }, idx) => {
    const billDiscountSharePaise = billShares[idx] || 0;
    const totalPaise = Math.max(0, afterLine - billDiscountSharePaise);
    const gst = Math.max(0, Number(item.gstRate) || 0);
    const netExTaxPaise = priceIncludesTax ? Math.round((totalPaise * 100) / (100 + gst)) : totalPaise;
    const paidQuantity = Math.max(0, Math.trunc(item.paidQuantity));
    const freeQuantity = Math.max(0, Math.trunc(item.freeQuantity || 0));
    const issuedQuantity = paidQuantity + freeQuantity;
    const costAvailable = item.costPaise !== null && Number.isFinite(item.costPaise);
    const costPaise = costAvailable ? Math.round(item.costPaise!) : null;
    const profitPaise = costAvailable ? netExTaxPaise - costPaise! : null;
    const marginPct =
      costAvailable && netExTaxPaise > 0
        ? Math.round(((netExTaxPaise - costPaise!) * 10000) / netExTaxPaise) / 100
        : null;
    const floorPaise = item.floorPaise != null ? Math.round(item.floorPaise) : null;
    const belowFloorPaise = floorPaise !== null && totalPaise < floorPaise ? floorPaise - totalPaise : 0;
    const belowFloor = belowFloorPaise > 0;
    const isLoss = profitPaise !== null && profitPaise < 0;
    const lossPaise = isLoss ? Math.abs(profitPaise!) : 0;
    const lossPerUnitPaise = isLoss && paidQuantity > 0 ? Math.round(lossPaise / paidQuantity) : 0;
    const isBreakEven = profitPaise === 0;
    const breakEvenTotalPaise = costAvailable
      ? priceIncludesTax
        ? Math.round((costPaise! * (100 + gst)) / 100)
        : costPaise!
      : null;
    const breakEvenUnitPaise =
      breakEvenTotalPaise !== null && paidQuantity > 0
        ? Math.ceil(breakEvenTotalPaise / paidQuantity)
        : null;
    const grossExTaxPaise = priceIncludesTax
      ? Math.round((grossPaise * 100) / (100 + gst))
      : grossPaise;
    const remainingSafeDiscountPct = !costAvailable
      ? null
      : netExTaxPaise > costPaise! && grossExTaxPaise > 0
        ? Math.round(((netExTaxPaise - costPaise!) * 10000) / grossExTaxPaise) / 100
        : 0;
    const headroomPct = !costAvailable
      ? null
      : netExTaxPaise > costPaise!
        ? Math.round(((netExTaxPaise - costPaise!) * 10000) / netExTaxPaise) / 100
        : 0;

    return {
      id: item.id,
      paidQuantity,
      freeQuantity,
      issuedQuantity,
      grossPaise,
      lineDiscountPaise,
      billDiscountSharePaise,
      totalPaise,
      netExTaxPaise,
      costPaise,
      costAvailable,
      profitPaise,
      marginPct,
      floorPaise,
      belowFloorPaise,
      belowFloor,
      isLoss,
      lossPaise,
      lossPerUnitPaise,
      isBreakEven,
      breakEvenTotalPaise,
      breakEvenUnitPaise,
      remainingSafeDiscountPct,
      headroomPct,
    };
  });

  const totalPaise = lines.reduce((s, l) => s + l.totalPaise, 0);
  const netExTaxPaise = lines.reduce((s, l) => s + l.netExTaxPaise, 0);
  const allCosted = lines.length > 0 && lines.every((l) => l.costAvailable);
  const anyCosted = lines.some((l) => l.costAvailable);
  const billProfitPaise = anyCosted
    ? lines.reduce((s, l) => s + (l.profitPaise ?? 0), 0)
    : null;
  const lossLineCount = lines.filter((l) => l.isLoss).length;
  const belowFloorCount = lines.filter((l) => l.belowFloor).length;
  const costUnavailableCount = lines.filter((l) => !l.costAvailable).length;

  return {
    lines,
    totalPaise,
    netExTaxPaise,
    billProfitPaise,
    allCosted,
    lossLineCount,
    belowFloorCount,
    costUnavailableCount,
  };
}

export interface ModeSwitchPreviewInput {
  cartKey: string;
  quantity: number;
  mrp: number;
  retailRate?: number | null;
  wholesaleRate?: number | null;
  wholesale?: number | null;
  packSize?: number;
  discountPct?: number;
  customUnitPrice?: number | null;
  wholesaleOverride?: boolean;
}

export function resolveItemRateForMode(
  item: ModeSwitchPreviewInput,
  mode: PricingMode,
): number {
  const pack = Math.max(1, item.packSize || 1);
  if (mode === 'WHOLESALE') {
    const stripWholesale = item.wholesaleRate ?? item.wholesale;
    if (stripWholesale != null && stripWholesale > 0) return stripWholesale / pack;
  } else {
    if (item.retailRate != null && item.retailRate > 0) return item.retailRate / pack;
  }
  return item.mrp;
}

export function computeModeSwitchPreview(
  items: ModeSwitchPreviewInput[],
  currentMode: PricingMode,
  nextMode: PricingMode,
  overwriteManualOverrides: boolean,
): {
  oldTotalPaise: number;
  newTotalPaise: number;
  manualOverrideCount: number;
} {
  const calc = (mode: PricingMode, respectOverride: boolean) =>
    items.reduce((sum, item) => {
      const hasOverride = item.customUnitPrice != null && item.customUnitPrice >= 0;
      const unitRate =
        hasOverride && respectOverride
          ? item.customUnitPrice!
          : resolveItemRateForMode(item, mode);
      const gross = Math.round(unitRate * item.quantity * 100);
      const disc = item.discountPct ? Math.round((gross * item.discountPct) / 100) : 0;
      return sum + Math.max(0, gross - disc);
    }, 0);

  return {
    oldTotalPaise: calc(currentMode, true),
    newTotalPaise: calc(nextMode, !overwriteManualOverrides),
    manualOverrideCount: items.filter((i) => i.customUnitPrice != null && i.customUnitPrice >= 0).length,
  };
}
