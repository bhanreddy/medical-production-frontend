import type { CartItem } from './cartStore';
type Row = Record<string, any>;
// Allocate in expiry order without counting stock twice across different prescription lines.
export function visitCart(data: Row, preferred: Record<string, string> = {}) {
  const items: CartItem[] = [],
    stock = new Map<string, number>();
  if (!data.customer || data.expired || data.state !== 'VERIFIED') return items;
  for (const l of data.lines) {
    if (l.destination !== 'HOME' || l.hold || !l.max) continue;
    let left = l.max;
    const batches = [...l.batches].sort(
      (a, b) => Number(b.id === preferred[l.id]) - Number(a.id === preferred[l.id]),
    );
    for (const b of batches) {
      const available = stock.get(b.id) ?? Number(b.quantity_remaining);
      const qty = Math.min(left, available);
      if (qty < 1) continue;
      stock.set(b.id, available - qty);
      left -= qty;
      items.push({
        cartKey: l.id + ':' + b.id,
        batchId: b.id,
        batchNumber: b.batch_number,
        expiry: String(b.expiry_date).slice(0, 10),
        qty,
        maxQty: qty,
        mrp: Number(b.mrp),
        gstRate: Number(l.gst_rate || 0),
        discountPct: 0,
        product: {
          id: l.matched_product_id,
          name: l.product + ' · ' + l.sale_unit,
          genericName: '',
          manufacturer: '',
          schedule: l.h1 ? 'SCHEDULE_H1' : '',
          prescriptionRequired: true,
        },
        allocation: {
          visit_prescription_line_id: l.id,
          prescription_item_id: l.item_id,
          expected_revision: data.revision,
        },
      });
      if (!left) break;
    }
  }
  return items;
}
export function checkVisitCart(current: Row, original: Row, items: CartItem[]) {
  if (
    current.revision !== original.revision ||
    current.customer?.id !== original.customer?.id ||
    current.expired ||
    !current.customer
  )
    throw Error('Prescription changed. Return to the pharmacy queue and reopen this bill.');
  const used = new Map<string, number>();
  for (const item of items) {
    const line = current.lines.find((l: Row) => l.id === item.allocation?.visit_prescription_line_id);
    const batch = line?.batches.find((b: Row) => b.id === item.batchId);
    const count = (used.get(item.batchId) || 0) + item.qty;
    used.set(item.batchId, count);
    if (
      !line?.max ||
      !batch ||
      count > batch.quantity_remaining ||
      item.mrp !== Number(batch.mrp) ||
      item.product.id !== line.matched_product_id
    )
      throw Error('Availability changed. Reopen this prescription before accepting payment.');
  }
}
