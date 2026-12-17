export const templates = {
  medicines: 'name,generic_name,manufacturer,category,gst_rate,hsn_code,barcode',
  customers: 'name,phone,email,address',
  inventory: 'medicine_name,batch_number,expiry_date,quantity,mrp,purchase_price,gst_rate',
};
export type ImportKind = keyof typeof templates;
export function importRows(kind: ImportKind, rows: Record<string, string>[]) {
  return rows.map((r, index) => {
    const name = r.name || r.Name;
    const check = (ok: unknown, label: string) => {
      if (!ok) throw Error('Row ' + (index + 2) + ' requires ' + label + '.');
    };
    if (kind === 'customers') {
      const phone = r.phone || r.Phone;
      check(name && phone, 'a name and phone number');
      return { name, phone, email: r.email || null, address: r.address || null };
    }
    const generic_name = r.generic_name || r.generic || null,
      gst_rate = Number(r.gst_rate || 0);
    check(Number.isFinite(gst_rate), 'a valid GST rate');
    if (kind === 'medicines') {
      check(name, 'a medicine name');
      return {
        name,
        generic_name,
        manufacturer: r.manufacturer || null,
        category: r.category || 'tablet',
        hsn_code: r.hsn_code || r.hsn || null,
        gst_rate,
        barcode: r.barcode || null,
      };
    }
    const medicine_name = r.medicine_name || name,
      batch_number = r.batch_number || r.batch,
      expiry_date = r.expiry_date || r.expiry,
      quantity = Number(r.quantity),
      mrp = Number(r.mrp),
      purchase_price = Number(r.purchase_price || r.cost);
    check(medicine_name && batch_number && expiry_date, 'medicine, batch and expiry');
    check(
      Number.isInteger(quantity) &&
        quantity > 0 &&
        r.mrp &&
        [mrp, purchase_price].every((v) => Number.isFinite(v) && v >= 0),
      'a quantity and valid prices',
    );
    return {
      medicine_name,
      batch_number,
      expiry_date,
      quantity,
      mrp,
      purchase_price,
      generic_name,
      gst_rate,
    };
  });
}
