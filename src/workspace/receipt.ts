import type { Row } from './data';
import { date } from './dates';
import { BILL_PRINT_STYLES } from './billPrintStyles';
import { BILL_PRINT_COPY as copy } from '../config/appContent';

const escapeText = (value: unknown) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const amount = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const paymentModes: Record<string, string> = {
  CASH: 'Cash',
  UPI: 'UPI',
  CARD: 'Card',
  DUE: 'Credit',
  CREDIT: 'Credit',
  MIXED: 'Split payment',
};
const printedValue=(i:Row)=>i.mrp_total_paise!=null?Number(i.mrp_total_paise)/100:Number(i.mrp??i.unit_price??0)*Number(i.quantity);
function lineItem(item: Row, inclusive: boolean) {
  const quantity = Number(item.quantity);
  const price = Number(item.unit_price ?? item.mrp ?? item.price);
  const tax = Number(item.gst_rate || 0);
  const pct = Number(item.discount_pct ?? item.discount_percent ?? 0);
  const base = quantity * price - Number(item.discount_amount ?? (quantity * price * pct) / 100);
  const total = Number(item.total ?? item.total_amount ?? base * (inclusive ? 1 : 1 + tax / 100));
  const batch = item.medicine_batches?.batch_number || item.batch_number;
  const expiry = item.medicine_batches?.expiry_date || item.expiry_date;
  return `<tr class="receipt-item-main">
  <td class="receipt-item-name">${escapeText(item.medicines?.name || item.medicine_name || 'Unknown product')}</td>
  <td class="receipt-number">${quantity}</td>
  <td class="receipt-number">${amount(total/quantity)}</td>
  <td class="receipt-number receipt-item-amount">${amount(total)}</td>
 </tr>
 <tr class="receipt-item-details"><td colspan="4"><div class="receipt-item-meta">
  ${batch ? `<span>Batch: <b>${escapeText(batch)}</b></span>` : ''}
  ${expiry ? `<span>Exp: <b>${date(String(expiry).slice(0, 10))}</b></span>` : ''}
  <span>MRP for qty ₹${amount(printedValue(item))}</span>
  <span>GST: ${tax}%</span>
  ${pct > 0 ? `<span>Disc: ${pct}%</span>` : ''}
 </div></td></tr>`;
}

// Native print and browser print consume the same self-contained document.
export function receiptHtml(sale: Row, shop: Row, customer: Row | null) {
  const items: Row[] = sale.sale_items ?? sale.items ?? [];
  const quantity = items.reduce((sum, item) => sum + Number(item.quantity), 0);
  const inclusive = sale.price_includes_tax === true || sale.price_includes_tax === 1;
  const tax = Number(sale.gst_amount ?? sale.tax_amount ?? sale.total_gst ?? 0);
  const discount = Number(sale.discount ?? sale.discount_amount ?? 0);
  const subtotal = Number(
    sale.subtotal ??
      sale.total_amount ??
      items.reduce((sum, item) => sum + Number(item.quantity) * Number(item.unit_price ?? item.mrp), 0),
  );
  const total = Number(
    sale.net_amount ?? sale.grand_total ?? sale.final_amount ?? subtotal - discount + (inclusive ? 0 : tax),
  );
  const paid =
    sale.paid_amount != null ? Number(sale.paid_amount) : sale.payment_status === 'paid' ? total : undefined;
  const balance = Number(sale.balance_due ?? (paid == null ? 0 : Math.round((total - paid) * 100) / 100));
  const mode = String(sale.payment_mode || sale.payment_method || '').toUpperCase();
  const created = new Date(sale.created_at);
  const time = Number.isFinite(created.getTime())
    ? created.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
    : '';
  const logo = String(shop.logo_url || '');
  const licence = shop.drug_licence_number || shop.drug_license_number;
  const name =
    customer?.name ||
    sale.customers?.name ||
    sale.customer_name ||
    (sale.customer_id ? 'Customer' : 'Walk-in customer');
  const phone = customer?.phone || sale.customers?.phone;
  const width = sale.paperWidthMm === 58 ? 58 : 80;
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer">
 <title>Invoice ${escapeText(sale.invoice_number)}</title>
 <style>${BILL_PRINT_STYLES} :root {--receipt-paper-width: ${width}mm}</style></head>
 <body><article class="bill-print-root bill-print-root--${width}">
 <header class="receipt-header">
 ${/^(data:image\/(png|jpeg|webp);base64,|https:\/\/)/i.test(logo) ? `<img class="receipt-logo" src="${escapeText(logo)}" alt="">` : ''}
 <h1 class="receipt-shop-name">${escapeText(shop.name || shop.medical_name)}</h1>
 ${shop.owner_name ? `<p class="receipt-owner">${copy.propPrefix} ${escapeText(shop.owner_name)}</p>` : ''}
 ${shop.address ? `<p class="receipt-address">${escapeText(shop.address)}</p>` : ''}
 ${shop.phone ? `<p class="receipt-phone">Phone: ${escapeText(shop.phone)}</p>` : ''}
 <div class="receipt-registration">
 ${shop.gstin ? `<p>GSTIN: ${escapeText(shop.gstin)}</p>` : ''}
 ${licence ? `<p>Drug licence: ${escapeText(licence)}</p>` : ''}</div>
 </header>
 <section class="receipt-invoice"><p class="receipt-kicker">Sales invoice</p>
 <div class="receipt-invoice-id"><span>Invoice no.</span><strong>${escapeText(sale.invoice_number)}</strong></div>
 <div class="receipt-date"><span>${date(sale.created_at)}</span><span>${time}</span></div>
 <div class="receipt-customer"><span>Customer</span><strong>${escapeText(name)}</strong>
 ${phone ? `<span class="receipt-customer-phone">${escapeText(phone)}</span>` : ''}</div></section>
 <table class="receipt-items"><colgroup><col class="receipt-col-item"><col class="receipt-col-qty"><col class="receipt-col-rate"><col class="receipt-col-amount"></colgroup>
 <thead><tr><th>Medicine</th><th class="receipt-number">Qty</th><th class="receipt-number">Sold at</th><th class="receipt-number">Amount</th></tr></thead>
 <tbody>${items.map((item) => lineItem(item, inclusive)).join('')}</tbody></table>
 <p class="receipt-item-count">${items.length} ${items.length === 1 ? 'item' : 'items'}<span>Total qty: ${Number(quantity.toFixed(3))}</span></p>
 <section class="receipt-totals"><dl class="receipt-summary">
 <div><dt>Subtotal</dt><dd>₹${amount(subtotal)}</dd></div>
 ${discount > 0 ? `<div><dt>Discount</dt><dd>-₹${amount(discount)}</dd></div>` : ''}
 <div><dt>${inclusive ? 'GST (included)' : 'GST'}</dt><dd>₹${amount(tax)}</dd></div></dl>
 <div><strong>Total savings ₹${amount(Math.max(0,items.reduce((s,i)=>s+printedValue(i),0)-total))}</strong></div>
 <div class="receipt-grand-total"><span>Total</span><strong>₹${amount(total)}</strong></div>
 <dl class="receipt-payment">
 ${mode ? `<div><dt>Payment</dt><dd>${escapeText(paymentModes[mode] || mode)}</dd></div>` : ''}
 ${paid != null ? `<div><dt>${sale.is_return ? 'Refunded' : 'Amount paid'}</dt><dd>₹${amount(Math.abs(paid))}</dd></div>` : ''}
 ${balance > 0 ? `<div class="receipt-balance"><dt>Balance due</dt><dd>₹${amount(balance)}</dd></div>` : ''}
 </dl></section>
 <footer class="receipt-footer">
 <p class="receipt-thanks">${escapeText(shop.invoice_footer || copy.thankYou)}</p>
 <p class="receipt-policy">${copy.returnPolicy}</p><p class="receipt-wish">${copy.closingWish}</p>
 <p class="receipt-powered">Nexsyrus Medical POS</p></footer>
 </article></body></html>`;
}
