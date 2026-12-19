import Papa from 'papaparse';
import { normalizeExpiryDateForApi } from '../api/purchases';

export function invoiceCsv(text: string, catalog: { id: string; name: string }[]) {
  const result = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: 'greedy',
    transformHeader: (key) => key.trim().toLowerCase(),
  });
  const keys = [
    'medicine_name',
    'batch_number',
    'expiry_date',
    'quantity',
    'purchase_price',
    'mrp',
    'gst_rate',
  ];
  if (
    result.errors.length ||
    !result.data.length ||
    result.data.length > 2000 ||
    keys.some((key) => !result.meta.fields?.includes(key))
  )
    throw Error('Use a CSV with up to 2,000 rows and these columns — ' + keys.join(', '));
  const matches = new Map<string, string>();
  for (const med of catalog) {
    const name = med.name.trim().toLowerCase();
    matches.set(name, matches.has(name) ? '' : med.id);
  }
  const values = (key: string) => new Set(result.data.map((row) => row[key]?.trim()).filter(Boolean));
  if (['invoice_number', 'invoice_date', 'supplier_name'].some((key) => values(key).size > 1))
    throw Error('Choose a single supplier invoice per file.');
  const first = result.data[0];
  const items = result.data.map((r, index) => {
    const name = r.medicine_name?.trim();
    const expiryDate = normalizeExpiryDateForApi(r.expiry_date || '');
    const quantity = Number(r.quantity),
      purchasePrice = Number(r.purchase_price),
      mrp = Number(r.mrp),
      gstRate = Number(r.gst_rate);
    if (
      !name ||
      !expiryDate ||
      !r.batch_number?.trim() ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0 ||
      ![purchasePrice, mrp].every(Number.isFinite) ||
      purchasePrice <= 0 ||
      mrp < purchasePrice ||
      !r.gst_rate?.trim() ||
      ![0, 5, 12, 18, 28].includes(gstRate) ||
      ['discount', 'discount_pct', 'free_quantity'].some((key) => r[key] && Number(r[key]) !== 0)
    )
      throw Error(
        'Check amounts, GST, expiry and batch on row ' +
          (index + 2) +
          '. Discounts and free units require manual review.',
      );
    return {
      medicineId: matches.get(name.toLowerCase()) || '',
      name,
      batchNumber: r.batch_number.trim(),
      expiryDate,
      quantity,
      purchasePrice,
      mrp,
      gstRate,
    };
  });
  return {
    items,
    invoice: first.invoice_number?.trim(),
    date: first.invoice_date?.trim(),
    supplier: first.supplier_name?.trim(),
  };
}
