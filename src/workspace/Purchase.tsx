import { randomUUID, digestStringAsync, CryptoDigestAlgorithm } from 'expo-crypto';
import { capture } from './Trade';
import { api } from './data';
import { invoiceCsv } from '@/services/invoiceCsv';
import { pick, textFile } from './files';
import { pages, useGet } from './data';
import { useShopAction } from '@/workspace/work/context';
import { useState, useEffect } from 'react';
import { Platform } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Plus, Camera, Trash2, Pencil, Check } from 'lucide-react-native';
import { buildCreatePurchaseBody, purchasesApi, type PurchaseFormLineInput } from '@/api/purchases';
import {
  Page,
  Panel,
  Badge,
  Act,
  Line,
  Table,
  Col,
  Fields,
  Field,
  Problem,
  Status,
  Dialog,
  T,
  go,
  useSpace,
} from './ui';
import { day, isDay, money, usePages, useJob, useKeys, keyOf, type Row } from './data';
import { MedicineSearch } from './MedicineSearch';
type Item = PurchaseFormLineInput & { name: string; issues?: string[]; code?: string };
const total = (r: Item) =>
  Math.round(r.quantity * r.purchasePrice * (1 - (r.discount || 0) / 100) * (100 + r.gstRate)) / 100;
const blank = { quantity: '1', gstRate: '12' };
export default function Purchase() {
  const { medicineId, medicineName } = useLocalSearchParams<{ medicineId?: string; medicineName?: string }>();
  const { order } = useLocalSearchParams<{ order?: string }>();
  const linked = useGet('/shortbook/order-drafts/' + order, undefined, !!order);
  const [receiptId, setReceiptId] = useState('');
  const [source, setSource] = useState<import('@/api/purchases').CreatePurchaseBody['invoice_import']>();
  const suppliers = usePages('/suppliers'),
    can = useShopAction('medical.procurement.manage'),
    job = useJob(),
    { c, subtle, small } = useSpace();
  const [supplier, select] = useState(''),
    [term, filter] = useState(''),
    [invoice, number] = useState(''),
    [date, received] = useState(day());
  const [items, set] = useState<Item[]>([]),
    [dialog, show] = useState(''),
    [draft, update] = useState<Row>(blank),
    [row, edit] = useState(-1),
    [saved, lock] = useState(false);
  const [exceptions, filterIssues] = useState(false),
    [hold, review] = useState<Row>(),
    [reason, explain] = useState('');
  const approve = useShopAction('medical.approve');
  async function upload() {
    if (order && !supplier) throw Error('Wait for the supplier order.');
    const f = await capture(supplier);
    if (!f) return;
    const first = f.lines[0];
    if (first.supplier) {
      const matches = vendors.filter((s) => s.name?.trim().toLowerCase() === first.supplier.toLowerCase());
      if (matches.length !== 1 || (supplier && supplier !== matches[0].id))
        throw Error('Invoice supplier differs from the selected supplier or is ambiguous.');
      select(matches[0].id);
    }
    if (first.invoice) number(first.invoice);
    if (first.date) received(first.date);
    setSource({
      request_id: randomUUID(),
      source_format: f.format,
      source_filename: f.filename,
      source_sha256: f.hash,
    });
    filterIssues(f.lines.some((i: Item) => i.issues?.length));
    set(f.lines);
  }
  const ready = can && !saved && !job.pending;
  const vendors = (suppliers.data || []).filter((r) => r.is_active !== false);
  function open(kind: string) {
    job.clear();
    show(kind);
  }
  function add(index = -1) {
    update(index < 0 ? blank : items[index]);
    edit(index);
    open('Item');
  }
  useEffect(() => {
    if (medicineId && medicineName) {
      update({ ...blank, medicineId, name: medicineName });
      show('Item');
    }
  }, [medicineId, medicineName]);
  useEffect(() => {
    if (!linked.data || !order) return;
    select(linked.data.supplier_id);
    setReceiptId(randomUUID());
  }, [order, linked.data?.id]);
  async function preview() {
    const file = await pick(['text/csv', 'application/csv', 'text/comma-separated-values']);
    if (!file) return;
    if ((file.size || 0) > 2_000_000) throw Error('Choose a CSV under 2 MB.');
    const text = await textFile(file);
    const rows = await pages('/inventory/medicines');
    const result = invoiceCsv(
      text,
      rows.map((r) => ({ id: keyOf(r), name: r.name })),
    );
    const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, text);
    const match = vendors.filter((v) => v.name?.trim().toLowerCase() === result.supplier?.toLowerCase());
    if (result.supplier && supplier && (match.length !== 1 || keyOf(match[0]) !== supplier))
      throw Error('Invoice supplier differs from the selected supplier.');
    if (match.length === 1 && !order) select(keyOf(match[0]));
    if (result.invoice) number(result.invoice);
    if (result.date) received(result.date);
    setSource({
      request_id: randomUUID(),
      source_format: 'csv',
      source_filename: file.name,
      source_sha256: hash,
    });
    set(result.items);
  }
  function clear() {
    review(undefined);
    explain('');
    filterIssues(false);
    setSource(undefined);
    if (order) {
      go('/inventory/reorder');
      return;
    }
    select('');
    number('');
    received(day());
    set([]);
    lock(false);
    open('');
  }
  function commitItem() {
    void job.run(async () => {
      const line: Item = {
        medicineId: draft.medicineId || '',
        name: draft.name,
        batchNumber: draft.batchNumber || '',
        expiryDate: draft.expiryDate || '',
        quantity: Number(draft.quantity),
        purchasePrice: Number(draft.purchasePrice),
        mrp: Number(draft.mrp),
        gstRate: Number(draft.gstRate),
        pack: draft.pack || 'UNIT',
        free: draft.free == null ? undefined : Number(draft.free),
        discount: Number(draft.discount || 0),
        code: draft.code,
      };
      buildCreatePurchaseBody({ invoiceNumber: invoice, items: [line] });
      set(row < 0 ? [...items, line] : items.map((item, i) => (i === row ? line : item)));
      show('');
    });
  }
  function save() {
    if (!ready) return;
    void job.run(async () => {
      if (!supplier) throw Error('Vendor is required.');
      if (!invoice.trim() || !isDay(date)) throw Error('Enter a supplier invoice number and received date.');
      if (!items.length) throw Error('Add at least one item.');
      const body = buildCreatePurchaseBody({
        supplierId: supplier,
        invoiceNumber: invoice,
        invoiceDate: date,
        items,
      });
      if (
        items.some(
          (i) =>
            !Number.isSafeInteger(i.free ?? 0) ||
            (i.free ?? 0) < 0 ||
            !Number.isFinite(i.discount ?? 0) ||
            (i.discount ?? 0) < 0 ||
            (i.discount ?? 0) > 100,
        )
      )
        throw Error('Check free quantities and discounts.');
      if (order && !receiptId) throw Error('Wait for the supplier order to load.');
      if (items.some((i) => i.issues?.length)) throw Error('Review each flagged line before posting.');
      const response = await api.post('/purchases', {
        ...body,
        invoice_import: source,
        ...(hold && reason.trim() ? { override_reason: reason } : {}),
        ...(order ? { reorder_order_id: order, reorder_receipt_id: receiptId } : {}),
      });
      if (response.status === 202) {
        review(response.data.data);
        throw Error('Invoice held for rate approval. Stock and payables are unchanged.');
      }
      review(undefined);
      lock(true);
    }, 'Purchase saved');
  }
  async function scan() {
    if (Platform.OS !== 'web' && !(await ImagePicker.requestCameraPermissionsAsync()).granted)
      throw Error('Camera permission is required to scan bills.');
    const photo = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.7 });
    if (photo.canceled) return;
    const asset = photo.assets[0];
    if (!asset.base64) throw Error('Unable to read photo.');
    const result = await purchasesApi.scanBill(asset.base64, asset.mimeType || 'image/jpeg');
    const match = vendors.find(
      (v) => v.name?.trim().toLowerCase() === result.supplierName.trim().toLowerCase(),
    );
    if (match) select(keyOf(match));
    if (result.billNumber) number(result.billNumber);
    if (result.invoiceDate) received(result.invoiceDate);
    set((prev) => [...prev, ...result.items.map((i) => ({ ...i, medicineId: '' }))]);
  }
  useKeys((e) => {
    if (dialog || !ready || !['F4', 'F6', 'F12'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'F4') {
      if (!order) open('Supplier');
    } else if (e.key === 'F6') add();
    else save();
  });
  return (
    <Page>
      <Line style={{ justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <Col style={{ gap: 4, flexBasis: 360, flexGrow: 1, flexShrink: 1 }}>
          <T bold size={small ? 21 : 26}>
            New purchase
          </T>
          <T muted size={13}>
            RECORD A SUPPLIER INVOICE AND RECEIVE STOCK.
          </T>
        </Col>
        <Line>
          <Badge tone={saved ? 'success' : 'warning'}>
            {saved ? 'Saved · Stock updated' : 'Unsaved draft'}
          </Badge>
          <Act
            label="Import invoice"
            compact
            kind="outline"
            disabled={!ready || !!items.length || !!source}
            onPress={() => job.run(upload)}
          />
          <Act
            label="Review CSV"
            compact
            kind="outline"
            disabled={!ready || !!items.length || !!source}
            onPress={() => job.run(preview)}
          />
          <Act
            label="Scan bill"
            icon={Camera}
            only={small}
            compact
            kind="quiet"
            disabled={!ready || !!source || !!order}
            onPress={() => job.run(scan)}
          />
        </Line>
      </Line>
      {order && (
        <Panel>
          <Problem error={linked.error} />
          <T bold>
            {linked.data?.po_number} · {linked.data?.supplier_name}
          </T>
          <T muted>{linked.data?.body}</T>
          <T>Enter only the items received in this delivery.</T>
        </Panel>
      )}
      {source && (
        <T bold>
          Review {source.source_filename} and confirm the supplier and catalog matches before saving.
        </T>
      )}
      <Panel
        style={{
          backgroundColor: saved ? c.surface : subtle,
          borderColor: saved ? c.border : c.primaryLight,
          padding: small ? 25 : 30,
          opacity: saved ? 0.6 : 1,
        }}
      >
        <Line style={{ alignItems: 'flex-end', gap: small ? 15 : 24 }}>
          <Col style={{ flexGrow: 1, flexBasis: 210, gap: 5 }}>
            <T size={12} bold>
              Supplier (F4)
            </T>
            <Status query={suppliers}>
              <Act
                label={vendors.find((x) => keyOf(x) === supplier)?.name || 'Choose supplier'}
                kind="outline"
                onPress={() => open('Supplier')}
                disabled={!ready || !!order}
              />
            </Status>
          </Col>
          <Field
            style={{ flexGrow: 1, flexBasis: 210 }}
            label="Supplier invoice number"
            placeholder="#INV-0000"
            value={invoice}
            onChange={number}
            editable={ready}
          />
          <Field
            style={{ flexGrow: 1, flexBasis: 180 }}
            label="Received date"
            placeholder="YYYY-MM-DD"
            value={date}
            onChange={received}
            editable={ready}
          />
        </Line>
      </Panel>
      <Line style={{ justifyContent: 'flex-end' }}>
        <Act label="Add item (F6)" icon={Plus} disabled={!ready} onPress={() => add()} />
      </Line>
      {source && (
        <Line>
          <T>
            {items.filter((i) => i.issues?.length).length} exceptions · Check the supplier, prices and units.
            Save each edited line to accept it.
          </T>
          <Act
            label={exceptions ? 'Show all lines' : 'Exceptions only'}
            compact
            onPress={() => filterIssues(!exceptions)}
          />
        </Line>
      )}
      {hold && (
        <Panel>
          <T bold>Invoice on hold</T>
          {hold.differences.map((d: Row, i: number) => (
            <T key={i}>
              {d.batch} · Ordered {money(d.expected)} · Billed {money(d.billed)} per unit
            </T>
          ))}
          {approve ? (
            <Field label="Rate approval reason" value={reason} onChange={explain} />
          ) : (
            <T>Manager approval required</T>
          )}
        </Panel>
      )}
      <Table
        data={exceptions ? items.filter((i) => i.issues?.length) : items}
        empty={
          <Col style={{ alignItems: 'center', padding: 18, gap: 6 }}>
            <T size={66} style={{ opacity: 0.55 }}>
              📥
            </T>
            <T bold size={20} muted style={{ textAlign: 'center' }}>
              ADD YOUR FIRST ITEM
            </T>
            <T muted size={11} style={{ textAlign: 'center', letterSpacing: 0.4 }}>
              CHOOSE ADD ITEM OR PRESS F6 TO ENTER A MEDICINE AND BATCH.
            </T>
          </Col>
        }
        columns={[
          [
            'Item name',
            (r) => (
              <Col>
                <T bold>{r.name}</T>
                <T muted>
                  {r.issues?.join(' · ') || ''} {r.pack || ''} {r.free ? ' + ' + r.free + ' free' : ''}
                </T>
                {!r.medicineId && <T color={c.warning}>Choose a catalog medicine</T>}
              </Col>
            ),
            1.5,
          ],
          ['Batch', (r) => r.batchNumber],
          ['Expiry', (r) => r.expiryDate],
          ['Qty', (r) => r.quantity, 0.5],
          ['Cost', (r) => money(r.purchasePrice)],
          ['MRP', (r) => money(r.mrp)],
          ['Total', (r) => money(total(r))],
          [
            'Action',
            (r, i) => (
              <Line>
                <Act
                  compact
                  only
                  icon={Pencil}
                  label={'Edit ' + r.name}
                  kind="outline"
                  disabled={!ready}
                  onPress={() => add(items.indexOf(r))}
                />
                <Act
                  compact
                  only
                  icon={Trash2}
                  label={'Remove ' + r.name}
                  kind="quiet"
                  disabled={!ready}
                  onPress={() => set(items.filter((x) => x !== r))}
                />
              </Line>
            ),
            1.35,
          ],
        ]}
      />
      <Panel>
        <Line>
          <Col style={{ flexGrow: 1, gap: 4 }}>
            <T muted size={12}>
              TOTAL INVOICE VALUE (INCLUDING GST)
            </T>
            <T bold size={24}>
              {money(items.reduce((n, r) => n + total(r), 0))}
            </T>
          </Col>
          <Act
            label={saved ? 'New draft' : 'Clear draft'}
            kind="outline"
            disabled={job.pending}
            onPress={clear}
          />
          {saved ? (
            <Act label="View purchases" onPress={() => go('/purchases')} />
          ) : (
            <Act
              icon={Check}
              label={hold && reason.trim() ? 'Approve and post invoice' : 'Save purchase (F12)'}
              disabled={!ready}
              busy={job.pending}
              onPress={save}
            />
          )}
        </Line>
        {!can && <T muted>Only the owner can record purchases.</T>}
        <Problem error={!dialog && job.error} />
      </Panel>
      <Dialog open={dialog === 'Supplier'} title="Choose supplier" close={() => show('')}>
        <Field label="Search suppliers" value={term} onChange={filter} autoFocus />
        {vendors
          .filter((v) => v.name.toLowerCase().includes(term.toLowerCase()))
          .map((v) => (
            <Act
              key={keyOf(v)}
              label={v.name}
              kind={supplier === keyOf(v) ? 'soft' : 'outline'}
              onPress={() => {
                select(keyOf(v));
                filter('');
                show('');
              }}
            />
          ))}
        {!vendors.length && (
          <Act
            label="Open suppliers"
            onPress={() => {
              show('');
              go('/suppliers');
            }}
          />
        )}
      </Dialog>
      <Dialog
        open={dialog === 'Item'}
        maxWidth={512}
        title={row < 0 ? 'Add purchase item' : 'Edit purchase item'}
        close={() => show('')}
        footer={<Act label={row < 0 ? 'Add item' : 'Save item'} onPress={commitItem} />}
      >
        {draft.medicineId ? (
          <Act kind="soft" label={draft.name + ' ×'} onPress={() => update({ ...draft, medicineId: '' })} />
        ) : (
          <MedicineSearch
            initial={draft.name || ''}
            label="Product (Search)"
            onPick={({ product: p }) =>
              update({ ...draft, name: p.name, medicineId: p.id, gstRate: p.gst_rate })
            }
          />
        )}
        <Fields
          columns={2}
          spec={[
            ['batchNumber', 'Batch number'],
            ['expiryDate', 'Expiry date', 'date'],
          ]}
          values={draft}
          set={update}
        />
        <Fields
          columns={3}
          spec={[
            ['quantity', 'Quantity', 'number'],
            ['purchasePrice', 'Cost price (₹)', 'number'],
            ['mrp', 'MRP (₹)', 'number'],
          ]}
          values={draft}
          set={update}
        />
        <Fields
          columns={3}
          spec={[
            ['pack', 'Price and quantity unit', '', ['UNIT', 'STRIP', 'BOX']],
            ['free', 'Free quantity', 'number'],
            ['discount', 'Discount %', 'number'],
          ]}
          values={draft}
          set={update}
        />
        <T muted>{draft.issues?.join(' · ')}</T>
        {draft.code && supplier && draft.medicineId && (
          <Act
            kind="outline"
            label={'Remember supplier code ' + draft.code}
            onPress={() =>
              job.run(
                () => api.post('/trade/alias', { medicine: draft.medicineId, supplier, code: draft.code }),
                'Supplier code saved',
              )
            }
          />
        )}
        <Fields spec={[['gstRate', 'GST %', '', ['0', '5', '12', '18', '28']]]} values={draft} set={update} />
        <Problem error={job.error} />
      </Dialog>
    </Page>
  );
}
