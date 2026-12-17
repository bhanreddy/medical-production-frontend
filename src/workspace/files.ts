import * as Picker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import * as Print from 'expo-print';
import { Platform } from 'react-native';
import Papa from 'papaparse';
import { receiptHtml } from './receipt';
import { read, type Row } from './data';
export async function pick(type: string | string[]) {
  const result = await Picker.getDocumentAsync({ type, copyToCacheDirectory: true });
  return result.canceled ? null : result.assets[0];
}
export async function textFile(asset: Picker.DocumentPickerAsset) {
  return asset.file ? asset.file.text() : new File(asset.uri).text();
}
export async function save(name: string, content: string | Uint8Array<ArrayBuffer>, mime: string) {
  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return;
  }
  const file = new File(Paths.cache, Date.now() + '-' + name);
  file.create();
  file.write(content);
  try {
    await Sharing.shareAsync(file.uri, { mimeType: mime });
  } finally {
    file.delete();
  }
}
export const csv = (name: string, rows: unknown[][]) =>
  save(name + '.csv', Papa.unparse(rows, { escapeFormulae: true }), 'text/csv;charset=utf-8');
export async function printBill(sale: Row) {
  const [shop, customer] = await Promise.all([
    read('/clinics/me'),
    sale.customer_id ? read('/customers/' + sale.customer_id) : null,
  ]);
  const items: Row[] = sale.sale_items ?? sale.items ?? [];
  const catalog = new Map<string, Promise<Row | undefined>>();
  // Old receipts can lack the joined medicine and batch objects.
  const lines = await Promise.all(
    items.map(async (item) => {
      const id = item.medicine_id || item.product_id;
      if (
        !id ||
        ((item.medicines?.name || item.medicine_name) &&
          (item.medicine_batches?.batch_number || item.batch_number))
      )
        return item;
      if (!catalog.has(id))
        catalog.set(
          id,
          read('/inventory/medicines/' + encodeURIComponent(id)).catch(() => undefined),
        );
      const product = await catalog.get(id);
      const batch = (product?.medicine_batches || product?.batches || []).find(
        (b: Row) => (b.id || b._local_id) === item.batch_id,
      );
      return {
        ...item,
        medicine_name: item.medicine_name || product?.name,
        batch_number: item.batch_number || batch?.batch_number,
        expiry_date: item.expiry_date || batch?.expiry_date,
      };
    }),
  );
  const html = receiptHtml({ ...sale, sale_items: lines }, shop, customer);
  if (Platform.OS !== 'web') {
    await Print.printAsync({ html });
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'position:fixed;width:0;height:0;border:0';
    frame.onload = () => {
      try {
        frame.contentWindow!.print();
        resolve();
      } catch (e) {
        reject(e);
      } finally {
        setTimeout(() => frame.remove(), 2000);
      }
    };
    frame.srcdoc = html;
    document.body.appendChild(frame);
  });
}
