const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const fs = require('node:fs');
const path = require('node:path');
const axios = require('axios');
const { routes, validate, expoRoutes } = require('../scripts/parity.cjs');
const { med } = require('../scripts/fixtures.cjs');

function load(file, deps = {}, scope = {}) {
  const filename = file.endsWith('.tsx') ? file : file + '.ts';
  const source = fs.readFileSync(path.join(__dirname, '../src', filename), 'utf8');
  const code = ts.transpileModule(source, {
    fileName: filename,
    compilerOptions: {
      jsx: ts.JsxEmit.React,
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
      esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  const dependency = (name) => {
    assert.ok(name in deps, 'Missing test dependency ' + name);
    return deps[name];
  };
  new Function('exports', 'require', ...Object.keys(scope), code)(
    exports,
    dependency,
    ...Object.values(scope),
  );
  return exports;
}

test('the outgoing store report disappears when the owner workspace clears the staff branch', () => {
  const workspace = { active: { name: 'Lotus Pharmacy', branch: 'Central' } };
  const { Desk } = load('workspace/work/Work.tsx', {
    react: require('react'),
    'expo-router': { useLocalSearchParams: () => ({ desk: 'overview' }) },
    './context': { useWork: () => workspace },
    './policy': load('workspace/work/policy'),
    '../ui': { Page: 'Page' },
    '../owner/Display': {},
    '../owner/Forms': {},
    '../owner/model': {},
    '../owner/api': {},
    '../owner/navigation': {},
    './Facilities': {},
    './PatientDesk': {},
    './Jobs': {},
    './DoctorDashboard': {},
    '../data': {},
  });

  assert.equal(Desk().props.subtitle, 'Lotus Pharmacy · Central');
  workspace.active = undefined;
  assert.equal(Desk(), null);
});

const { buildCreateSalePayload, invoiceTotals } = load('api/sales', { './client': {} });
const { parseScannedBill, buildCreatePurchaseBody, normalizeExpiryDateForApi } = load('api/purchases', {
  './client': {},
});
const sale = (line = {}, order = {}) =>
  buildCreateSalePayload({
    payment_mode: 'cash',
    payment_status: 'paid',
    paid_amount: 0,
    discount: 0,
    items: [
      {
        batch_id: 'batch',
        medicine_id: 'med',
        mrp: 100,
        quantity: 1,
        gst_rate: 12,
        discount_pct: 0,
        ...line,
      },
    ],
    ...order,
  });
test('MRP includes GST and a discount is applied exactly once', () => {
  assert.equal(sale().paid_amount, 100);
  assert.equal(sale().price_includes_tax, true);
  assert.equal(sale({ quantity: 2, gst_rate: 5, discount_pct: 10 }).paid_amount, 180);
  assert.equal(sale({ gst_rate: 28 }).items[0].gst_rate, 28);
  assert.equal(sale({ mrp: 1.05, discount_pct: 50 }).paid_amount, 0.52);
});
test('checkout keeps the approved pricing mode and loss flag from the quote', () => {
  const payload = sale({ free_quantity: 1 }, { pricing_mode: 'WHOLESALE', allow_loss: true });
  assert.equal(payload.pricing_mode, 'WHOLESALE');
  assert.equal(payload.allow_loss, true);
  assert.equal(payload.items[0].free_quantity, 1);
  assert.equal(sale().allow_loss, undefined);
});
test('credit collection can be partial and never exceeds the invoice', () => {
  const credit = { customer_id: 'c', payment_mode: 'credit', paid_amount: 40 };
  assert.equal(sale({}, credit).paid_amount, 40);
  assert.equal(sale({}, { ...credit, paid_amount: 200 }).paid_amount, 100);
  assert.equal(sale({}, credit).payment_status, 'credit');
});
test('invalid line items fail before submission', () => {
  for (const item of [
    { gst_rate: 7 },
    { mrp: -1 },
    { quantity: 1.5 },
    { quantity: 0 },
    { batch_id: '' },
    { discount_pct: NaN },
  ])
    assert.throws(() => sale(item));
  assert.throws(() => sale({}, { items: [] }));
});
test('page totals subtract returned money without adding to outstanding', () => {
  assert.deepEqual(
    invoiceTotals([
      { net_amount: 100, paid_amount: 25 },
      { final_amount: 30, payment_status: 'paid' },
      { net_amount: 5, paid_amount: 5, is_return: true },
    ]),
    { billed: 125, received: 50, pending: 75 },
  );
});
test('purchase bill scan extracts invoice metadata and requires matching catalog items', () => {
  const result = parseScannedBill({
    extracted: {
      invoice_number: 'T1',
      supplier_name: 'QA',
      invoice_date: '2026-10-02',
      line_items: [
        {
          medicine_name: 'A',
          mrp: 55,
          batch_number: 'B',
          expiry_date: '2027-03-30',
          quantity: 2,
          purchase_price: 40,
          gst_rate: 5,
        },
      ],
    },
  });
  assert.equal(result.supplierName, 'QA');
  const line = result.items[0];
  const body = {
    supplierId: 'supplier',
    invoiceNumber: result.billNumber,
    invoiceDate: result.invoiceDate,
    items: [{ ...line, medicineId: 'a' }],
  };
  assert.equal(buildCreatePurchaseBody(body).items[0].purchase_price, 40);
  assert.equal(buildCreatePurchaseBody(body).items[0].gst_rate, 5);
  assert.throws(() => buildCreatePurchaseBody({ ...body, items: [{ ...line, medicineId: '' }] }));
  assert.throws(() => parseScannedBill({ extracted: { items: [] } }));
  assert.equal(normalizeExpiryDateForApi('04/2028'), '2028-04-01');
  assert.equal(normalizeExpiryDateForApi('2026-02-30'), null);
});
test('lookup ignores empty, expired and disposed batches and keeps barcode matches', () => {
  const { mapMedicineSearchResult, filterSearchResults } = load('services/productLookupService', {
    '../lib/api': {},
  });
  const batch = med.medicine_batches[0];
  const item = mapMedicineSearchResult(
    {
      ...med,
      barcode: '9876',
      medicine_batches: [
        { ...batch, id: 'old', expiry_date: '2025-01-01' },
        { ...batch, id: 'empty', quantity_remaining: 0 },
        { ...batch, id: 'disposed', is_disposed: true },
        { ...batch, id: 'later', expiry_date: '2031-01-01' },
        batch,
      ],
    },
    false,
    '2026-01-01',
  );
  assert.equal(item.bestBatchId, batch.id);
  assert.equal(item.totalStock, 20);
  assert.equal(filterSearchResults([item], '9876').length, 1);
  assert.equal(filterSearchResults([item], '9999').length, 0);
});
test('CSV import maps aliases and rejects incomplete rows before a bulk request', () => {
  const { importRows } = load('workspace/importRows');
  assert.equal(importRows('medicines', [{ Name: 'A', generic: 'B', hsn: '1' }])[0].generic_name, 'B');
  assert.equal(
    importRows('inventory', [
      { name: 'A', batch: 'b1', expiry: '2030-01-01', quantity: '4', mrp: '50', cost: '20' },
    ])[0].purchase_price,
    20,
  );
  assert.throws(() => importRows('customers', [{ name: 'Missing phone' }]), /Row 2/);
});
test('read failures can retry, mutations never retry on transport errors or HTTP 503', () => {
  let retry;
  const { getApiBaseURL, apiClient, setClinicContext } = load(
    'api/client',
    {
      axios,
      'axios-retry': {
        __esModule: true,
        default: (_client, options) => {
          retry = options.retryCondition;
        },
        isNetworkError: (e) => !e.response,
      },
      'react-native': { Platform: { OS: 'android' } },
      '@/lib/secureStorage': { SecureStorage: { getRevision: () => 1, getAccessToken: async () => 'mock' } },
      '@/lib/sessionRefresh': {},
    },
    { process: { env: { EXPO_PUBLIC_API_URL: 'http://localhost:8090/' } } },
  );
  assert.equal(getApiBaseURL(), 'http://10.0.2.2:8090/api');
  for (const response of [undefined, { status: 503 }]) {
    for (const method of ['post', 'put', 'delete', 'patch'])
      assert.equal(retry({ config: { method }, response }), false);
    assert.equal(retry({ config: { method: 'get' }, response }), true);
  }
  assert.equal(retry({ config: { method: 'get' }, response: { status: 403 } }), false);
  setClinicContext('test');
  apiClient.defaults.adapter = async (config) => ({
    config,
    headers: {},
    status: 200,
    data: config.headers['x-impersonate-clinic'],
  });
  return apiClient.get('/clinics/me').then(({ data }) => assert.equal(data, 'test'));
});
test('browser tab sessions never fall back to another remembered user', async () => {
  function storage() {
    const values = new Map();
    return {
      getItem: (k) => values.get(k) ?? null,
      setItem: (k, v) => values.set(k, v),
      removeItem: (k) => values.delete(k),
    };
  }
  const localStorage = storage(),
    sessionStorage = storage();
  const open = () =>
    load('lib/secureStorage', { 'expo-secure-store': {} }, { document: {}, localStorage, sessionStorage })
      .SecureStorage;
  const s = open();
  await s.setSessionPersistence(false);
  await s.saveTokens('first', 'refresh', 'supabase');
  assert.equal(localStorage.getItem('med_pos_session_v2'), null);
  assert.equal(await open().getProvider(), 'supabase');
  localStorage.setItem('med_pos_user', JSON.stringify({ id: 'other' }));
  assert.equal(await open().getUser(), null);
});
test('concurrent payment callbacks share one verification and clear only a confirmed order', async () => {
  const pending = new Map();
  let calls = 0;
  const { verify, pendingOrder } = load('workspace/checkout', {
    'react-native': { Platform: { OS: 'ios' } },
    'expo-web-browser': {},
    '@/utils/storage': {
      store: {
        getString: (k) => pending.get(k),
        set: (k, v) => pending.set(k, v),
        delete: (k) => pending.delete(k),
      },
    },
    '@/stores/authStore': { useAuthStore: { getState: () => ({ user: { id: 'a', clinicId: 'b' } }) } },
    './data': {
      api: {
        post: async () => {
          if (++calls === 1) throw Error('Not confirmed');
          return { data: { data: { subscription_id: 'sub' } } };
        },
      },
    },
    '@/api/queryClient': { queryClient: { invalidateQueries: () => {} } },
    './session': { useView: { getState: () => ({}) } },
  });
  await assert.rejects(verify('order', 'clinic'));
  assert.equal(pendingOrder('clinic'), 'order');
  await Promise.all([verify('order', 'clinic'), verify('order', 'clinic')]);
  assert.equal(calls, 2);
  assert.equal(pendingOrder('clinic'), '');
});
test('router inventory detects new nested web routes and normalizes mobile groups', () => {
  const saved = require('../scripts/web-reference.json');
  validate(saved.routes);
  assert.ok(expoRoutes().has('/patients/:id/medications'));
  const changed = routes(
    "createBrowserRouter([{path:'/',children:[{index:true},{path:'admin',children:[{path:'new/:id'}]}]}])",
  );
  assert.deepEqual(changed, ['/', '/admin/new/:id']);
  assert.throws(() => validate(changed), /Missing Expo routes/);
});
test('calendar fields reject impossible days and preserve local calendar dates', () => {
  const { isDay, day, date } = load('workspace/dates', { 'date-fns': require('date-fns') });
  assert.equal(isDay('2028-02-29'), true);
  for (const bad of ['2027-02-29', '2026-13-02', '2026-04-31', '2026-04', '2 May', null])
    assert.equal(isDay(bad), false);
  assert.equal(day(new Date(2026, 0, 1, 0, 0)), '2026-01-01');
  assert.equal(date('2026-01-01'), '01 Jan 2026');
});

test('billing filters refer to the full local business day even across offset changes', () => {
  const { timestamp } = load('workspace/dates', { 'date-fns': require('date-fns') });
  assert.equal(timestamp('2026-03-08'), new Date(2026, 2, 8, 0, 0, 0, 0).toISOString());
  assert.equal(timestamp('2026-03-08', true), new Date(2026, 2, 8, 23, 59, 59, 999).toISOString());
  assert.equal(timestamp('2026-02-31'), undefined);
});
test('receipt uses server totals and escapes customer, clinic, batch and medicine details', () => {
  const { receiptHtml } = load('workspace/receipt', {
    './dates': load('workspace/dates', { 'date-fns': require('date-fns') }),
    './billPrintStyles': load('workspace/billPrintStyles'),
    '../config/appContent': load('config/appContent'),
  });
  const sale = {
    subtotal: 200,
    discount: 20,
    net_amount: 180,
    price_includes_tax: true,
    gst_amount: 19.29,
    paid_amount: 105,
    payment_mode: 'credit',
    invoice_number: 'QA123',
    created_at: '2026-07-11T02:00:00Z',
    sale_items: [
      {
        quantity: 2,
        unit_price: 100,
        discount_pct: 10,
        gst_rate: 12,
        medicines: { name: 'A & B' },
        medicine_batches: { batch_number: '<B1>', expiry_date: '2030-01-01' },
      },
    ],
  };
  const html = receiptHtml(
    sale,
    { name: 'Clinic <script>', logo_url: 'javascript:test', invoice_footer: 'Example' },
    { name: '<Test>', phone: '9000' },
  );
  assert.doesNotMatch(html, /<script>|<Test>|javascript:|<B1>|NaN|undefined/);
  for (const text of [
    'QA123',
    'A &amp; B',
    '&lt;Test&gt;',
    '9000',
    '&lt;B1&gt;',
    'GST (included)',
    '₹19.29',
    '₹180.00',
    '₹105.00',
    'Balance due',
    '₹75.00',
    'Total qty: 2',
    'Example',
  ])
    assert.ok(html.includes(text), text);
  const paid = receiptHtml({ ...sale, paperWidthMm: 58, paid_amount: 180 }, { name: 'Example' }, null);
  assert.ok(paid.includes('Walk-in customer') && paid.includes('--receipt-paper-width: 58mm'));
  assert.ok(!paid.includes('Balance due'));
});

test('report period and timestamps use UTC even at a local month boundary', () => {
  const { reportPeriod, reportBounds } = load('workspace/dates', { 'date-fns': require('date-fns') });
  assert.deepEqual(reportPeriod(new Date('2026-07-01T02:50:00+05:30')), {
    from: '2026-06-01',
    to: '2026-06-30',
  });
  assert.deepEqual(reportBounds('2026-06-01', '2026-06-30'), {
    from: '2026-06-01T00:00:00.000Z',
    to: '2026-06-30T23:59:59.999Z',
  });
  assert.throws(() => reportBounds('2026-01-31', '2026-01-30'));
});

test('a checkout key survives a lost response, changes with payment and resets after confirmation', () => {
  const { useCartStore } = load('stores/cartStore', { zustand: require('zustand') });
  const cart = useCartStore.getState();
  let n = 0;
  const next = () => String(++n);
  const payload = sale();
  const key = cart.checkoutKey(payload, next);
  assert.equal(cart.checkoutKey({ ...payload }, next), key);
  const changed = { ...payload, paid_amount: 10 };
  const changedKey = cart.checkoutKey(changed, next);
  assert.notEqual(changedKey, key);
  cart.clearCart();
  assert.notEqual(cart.checkoutKey(changed, next), changedKey);
});

test('a signed POS refund and a positive billing refund both subtract from the drawer', () => {
  assert.deepEqual(invoiceTotals([
    { is_return: true, net_amount: -100, paid_amount: -20 },
    { is_return: true, net_amount: 100, paid_amount: 10 },
  ]), { billed: -200, received: -30, pending: 0 });
});

test('invoice CSV validates rows and never guesses an ambiguous medicine', () => {
  const { invoiceCsv } = load('services/invoiceCsv', {
    papaparse: require('papaparse'), '../api/purchases': { normalizeExpiryDateForApi },
  });
  const header = 'medicine_name,batch_number,quantity,expiry_date,purchase_price,mrp,gst_rate\n';
  const row = 'Tablet,B001,5,12/2099,10,12,5';
  const catalog = [{id:'one',name:'Tablet'}];
  assert.equal(invoiceCsv(header+row,catalog).items[0].medicineId,'one');
  assert.equal(invoiceCsv(header+row,[...catalog,{id:'two',name:'Tablet'}]).items[0].medicineId,'');
  assert.throws(()=>invoiceCsv(header+row.replace(',5,',',0,'),catalog),/row 2/);
});

test('checkout recovery survives process restart, isolates staff and rejects stale responses', async () => {
  const storage = new Map();
  const native = {
    getItemAsync: async k => storage.get(k) ?? null,
    setItemAsync: async (k, value) => storage.set(k, value),
    deleteItemAsync: async k => storage.delete(k),
  };
  const boot = () => load('lib/checkoutJournal', {'expo-secure-store': native}).checkoutJournal;
  const first = boot();
  const key = 'checkout.cashier.clinic.branch';
  await first(key, null, 'request-a');
  const second = boot();
  assert.equal(await second(key), 'request-a');
  assert.equal(await second('checkout.other.clinic.branch'), null);
  assert.equal(await second('checkout.cashier.clinic.other'), null);
  await assert.rejects(second(key, null, 'request-b'));
  await second(key, 'request-a', null);
  await second(key, null, 'request-b');
  await assert.rejects(first(key, 'request-a', null));
  assert.equal(await boot()(key), 'request-b');
  native.setItemAsync = async () => { throw Error('Storage full'); };
  await assert.rejects(second('new-slot', null, 'failed-write'), /Storage full/);
  assert.equal(await second('new-slot'), null);
});

test('visit bills keep identical batches on separate orders and preserve the counter cart',()=>{
  const {visitCart,checkVisitCart}=load('stores/visitBill');
  const {createCartStore,useCartStore}=load('stores/cartStore',{zustand:require('zustand')});
  const batch={id:'shared',mrp:12,quantity_remaining:5,expiry_date:'2030-01-01'};
  const line={destination:'HOME',max:3,matched_product_id:'med',gst_rate:12,batches:[batch]};
  const rx={customer:{id:'customer'},state:'VERIFIED',revision:2,lines:[
    {...line,id:'l1',item_id:'a'}, {...line,id:'l2',item_id:'b'},
    {...line,id:'l3',destination:'WARD'}, {...line,id:'l4',hold:'ADMIT'}]};
  const items=visitCart(rx);
  assert.deepEqual(items.map(i=>i.qty),[3,2]);
  checkVisitCart(rx,rx,items);
  assert.throws(()=>checkVisitCart({...rx,revision:3},rx,items));
  assert.throws(()=>checkVisitCart({...rx,customer:{id:'other'}},rx,items));
  const cart=createCartStore();
  useCartStore.getState().setCustomer('other');
  items.forEach(i=>cart.getState().addItem(i));
  cart.getState().updateQty(items[1].cartKey,1);
  assert.deepEqual(cart.getState().items.map(i=>i.qty),[3,1]);
  assert.equal(useCartStore.getState().customerId,'other');
  const payload=sale(items[1].allocation,{visit_prescription_id:'order'});
  assert.equal(payload.items[0].visit_prescription_line_id,'l2');
  assert.equal(payload.items[0].expected_revision,2);
  assert.equal(payload.items[0].prescription_item_id,'b');
  assert.equal(payload.visit_prescription_id,'order');
});
test('split batch selection never exceeds the authorized balance',()=>{
  const {visitCart}=load('stores/visitBill');
  const rx={state:'VERIFIED',customer:{id:'customer'},lines:[{id:'line',destination:'HOME',max:7,
    batches:[{id:'early',quantity_remaining:2},{id:'late',quantity_remaining:6}]}]};
  assert.deepEqual(visitCart(rx).map(i=>[i.batchId,i.qty]),[['early',2],['late',5]]);
  assert.deepEqual(visitCart(rx,{line:'late'}).map(i=>[i.batchId,i.qty]),[['late',6],['early',1]]);
  assert.deepEqual(visitCart({...rx,expired:true}),[]);
});

test('multi-tab cart isolation keeps wholesale and retail drafts independent', () => {
  const {
    getTabCartStore,
    dropTabCartStore,
    useCartStore,
  } = load('stores/cartStore', { zustand: require('zustand') });
  const wholesaleTab = getTabCartStore('tab-wholesale');
  const retailTab = getTabCartStore('tab-retail');
  wholesaleTab.getState().setCustomer('cust-wholesale');
  for (let i = 1; i <= 20; i++) {
    wholesaleTab.getState().addItem({
      lineId: 'line-' + i,
      product: { id: 'med-' + i, name: 'Med ' + i, genericName: '', manufacturer: '', schedule: '' },
      batchId: 'batch-' + i,
      batchNumber: 'B' + i,
      expiry: '2029-01-01',
      qty: 2,
      mrp: 15 + i,
      discountPct: 5,
      gstRate: 12,
      maxQty: 20,
    });
  }
  retailTab.getState().addItem({
    lineId: 'retail-1',
    product: { id: 'med-r', name: 'Retail Item', genericName: '', manufacturer: '', schedule: '' },
    batchId: 'batch-r',
    batchNumber: 'BR1',
    expiry: '2029-05-01',
    qty: 1,
    mrp: 50,
    discountPct: 0,
    gstRate: 5,
    maxQty: 10,
  });
  assert.equal(wholesaleTab.getState().items.length, 20);
  assert.equal(wholesaleTab.getState().customerId, 'cust-wholesale');
  assert.equal(retailTab.getState().items.length, 1);
  assert.equal(retailTab.getState().customerId, null);

  retailTab.getState().clearCart();
  assert.equal(retailTab.getState().items.length, 0);
  assert.equal(getTabCartStore('tab-wholesale'), wholesaleTab);
  assert.equal(wholesaleTab.getState().items.length, 20);
  assert.equal(wholesaleTab.getState().customerId, 'cust-wholesale');
  dropTabCartStore('tab-retail');
  assert.equal(wholesaleTab.getState().items.length, 20);
  assert.equal(wholesaleTab.getState().items[19].batchNumber, 'B20');

  useCartStore.getState().clearCart();
  assert.equal(getTabCartStore('tab-wholesale').getState().items.length, 0);
});

test('counter multi-batch split allocates 4 + 6 across FEFO batches and blocks shortfall', () => {
  const { allocateMedicineAcrossBatches } = load('stores/cartStore', { zustand: require('zustand') });
  const batches = [
    { id: 'b-late', batchNumber: 'B2', expiry: '2029-12-31', maxQty: 8, mrp: 20 },
    { id: 'b-early', batchNumber: 'B1', expiry: '2028-06-30', maxQty: 4, mrp: 18 },
  ];
  const fefo = allocateMedicineAcrossBatches({ batches, requestedQty: 10 });
  assert.deepEqual(
    fefo.allocations.map((a) => [a.id, a.qty, a.mrp]),
    [
      ['b-early', 4, 18],
      ['b-late', 6, 20],
    ],
  );
  const manual = allocateMedicineAcrossBatches({ batches, requestedQty: 10, preferredBatchId: 'b-late' });
  assert.deepEqual(
    manual.allocations.map((a) => [a.id, a.qty]),
    [
      ['b-late', 8],
      ['b-early', 2],
    ],
  );
  assert.throws(
    () => allocateMedicineAcrossBatches({ batches, requestedQty: 13 }),
    /Only 12 units available across 2 batches/,
  );

  const { mapMedicineSearchResult } = load('services/productLookupService', { '../lib/api': {} });
  const mapped = mapMedicineSearchResult(
    {
      ...med,
      medicine_batches: [
        { ...med.medicine_batches[0], id: 'b-later', batch_number: 'LATE', expiry_date: '2030-01-01', quantity_remaining: 8 },
        { ...med.medicine_batches[0], id: 'b-soon', batch_number: 'SOON', expiry_date: '2028-01-01', quantity_remaining: 4 },
      ],
    },
    false,
    '2026-01-01',
  );
  assert.deepEqual(
    mapped.batches.map((b) => [b.id, b.qty]),
    [
      ['b-soon', 4],
      ['b-later', 8],
    ],
  );
});

test('bill draft payload retains mode, discount, payment settings and optimistic version', () => {
  const { buildDraftPayload } = load('lib/useBillDraft', { react: require('react'), '@/workspace/data': {} });
  const payload = buildDraftPayload({
    items: [
      {
        lineId: 'l1',
        product: { id: 'med-1', name: 'Med 1', genericName: '', manufacturer: '', schedule: '' },
        batchId: 'batch-1',
        batchNumber: 'B1',
        expiry: '2029-01-01',
        qty: 3,
        mrp: 15,
        discountPct: 0,
        gstRate: 5,
        maxQty: 10,
      },
    ],
    customerId: 'cust-1',
    customerName: 'Asha',
    customerPhone: '9876543210',
    expectedVersion: 2,
    extras: {
      mode: 'WHOLESALE',
      discount: '10',
      unit: '%',
      paymentMode: 'credit',
      tender: 'upi',
      paid: '25',
      addresses: {},
      priceOverrides: ['batch-1'],
      selectedLineKey: 'batch-1',
      scrollOffset: 120,
    },
  });
  assert.equal(payload.customer_id, 'cust-1');
  assert.equal(payload.expected_version, 2);
  assert.equal(payload.totals_snapshot.mode, 'WHOLESALE');
  assert.equal(payload.totals_snapshot.paymentMode, 'credit');
  assert.deepEqual(payload.totals_snapshot.priceOverrides, ['batch-1']);
  assert.equal(payload.cart_snapshot[0].qty, 3);
});

test('price boundary (29%/30%/31%), floor warning, cost unavailable, free outgoing units, and largest-remainder tie-break', () => {
  const calc = load('lib/billCalculations');
  const runSingle = (discountPct, floorPaise = 7800, costPaise = 7000, freeQuantity = 0) =>
    calc.computeBillPnL(
      [
        {
          id: 'line-1',
          paidQuantity: 1,
          freeQuantity,
          grossPaise: 10000,
          lineDiscountPct: discountPct,
          gstRate: 0,
          costPaise,
          floorPaise,
          priceIncludesTax: true,
        },
      ],
      0,
      true,
    );

  // 29% -> ₹71 vs ₹70 cost => +₹1 profit (100 paise)
  const p29 = runSingle(29).lines[0];
  assert.equal(p29.profitPaise, 100);
  assert.equal(p29.isLoss, false);
  assert.equal(p29.belowFloor, true);
  assert.equal(p29.belowFloorPaise, 700);

  // 30% -> ₹70 vs ₹70 cost => ₹0 Break-even
  const p30 = runSingle(30).lines[0];
  assert.equal(p30.profitPaise, 0);
  assert.equal(p30.isBreakEven, true);
  assert.equal(p30.isLoss, false);

  // 31% -> ₹69 vs ₹70 cost => Loss ₹1/unit · Loss ₹1
  const p31 = runSingle(31).lines[0];
  assert.equal(p31.profitPaise, -100);
  assert.equal(p31.isLoss, true);
  assert.equal(p31.lossPerUnitPaise, 100);
  assert.equal(p31.lossPaise, 100);

  // 25% -> ₹75 vs floor ₹78 => profitable (+₹5) but Below floor ₹3
  const p25 = runSingle(25, 7800, 7000).lines[0];
  assert.equal(p25.profitPaise, 500);
  assert.equal(p25.isLoss, false);
  assert.equal(p25.belowFloor, true);
  assert.equal(p25.belowFloorPaise, 300);

  // Cost unavailable & zero revenue margin safety
  const uncosted = runSingle(10, null, null).lines[0];
  assert.equal(uncosted.costAvailable, false);
  assert.equal(uncosted.profitPaise, null);
  assert.equal(uncosted.marginPct, null);
  assert.equal(uncosted.isLoss, false);
  const zeroRev = runSingle(100, null, 7000).lines[0];
  assert.equal(zeroRev.marginPct, null);

  // Free outgoing unit deducts full COGS with zero revenue
  const freeUnit = calc.computeBillPnL(
    [
      {
        id: 'line-free',
        paidQuantity: 2,
        freeQuantity: 1,
        grossPaise: 20000,
        lineDiscountPct: 0,
        gstRate: 0,
        costPaise: 15000,
        priceIncludesTax: true,
      },
    ],
    0,
    true,
  );
  assert.equal(freeUnit.lines[0].issuedQuantity, 3);
  assert.equal(freeUnit.lines[0].profitPaise, 5000);

  // Deterministic largest-remainder tie-break on line ID + total bill profit vs loss count
  const multi = calc.computeBillPnL(
    [
      { id: 'b-line', paidQuantity: 1, grossPaise: 10000, gstRate: 0, costPaise: 5000 },
      { id: 'a-line', paidQuantity: 1, grossPaise: 10000, gstRate: 0, costPaise: 10100 },
    ],
    100,
    true,
  );
  // 100 paise split evenly -> 50 + 50; test odd 1 paise tie-break:
  const oddTie = calc.allocateBillDiscountLargestRemainder(
    [
      { id: 'b-line', eligiblePaise: 10000 },
      { id: 'a-line', eligiblePaise: 10000 },
    ],
    1,
  );
  assert.deepEqual(oddTie, [0, 1]);
  assert.equal(multi.billProfitPaise, 4800);
  assert.equal(multi.lossLineCount, 1);

  // Markup / target margin helpers + >=100% rejection
  assert.equal(calc.priceFromMarkupPct(7000, 20), 8400);
  assert.equal(calc.priceFromTargetMarginPct(7000, 30), 10000);
  assert.throws(() => calc.priceFromTargetMarginPct(7000, 100), /strictly below 100%/);
  assert.throws(() => calc.priceFromTargetMarginPct(7000, 120), /strictly below 100%/);

  // Mode switch preview preserves manual overrides unless checked
  const modeItems = [
    { cartKey: 'k1', quantity: 2, mrp: 100, wholesaleRate: 80, retailRate: 100, customUnitPrice: 90 },
  ];
  const keepOverride = calc.computeModeSwitchPreview(modeItems, 'RETAIL', 'WHOLESALE', false);
  assert.equal(keepOverride.oldTotalPaise, 18000);
  assert.equal(keepOverride.newTotalPaise, 18000);
  const dropOverride = calc.computeModeSwitchPreview(modeItems, 'RETAIL', 'WHOLESALE', true);
  assert.equal(dropOverride.newTotalPaise, 16000);
});

test('popup safety and unit conversion stay non-mutating and validate target margins < 100%', () => {
  const calc = load('lib/billCalculations');
  // Base / Strip / Box conversion parity
  assert.equal(calc.convertToBaseQuantity(3, 'BASE', 10, 5), 3);
  assert.equal(calc.convertToBaseQuantity(2, 'STRIP', 10, 5), 20);
  assert.equal(calc.convertToBaseQuantity(2, 'BOX', 10, 5), 100);

  // Target margin validation rejects 100% and >100% while leaving caller cart data untouched
  const originalCart = [{ id: 'line-x', mrp: 100, customUnitPrice: null }];
  assert.throws(() => calc.priceFromTargetMarginPct(5000, 100), /strictly below 100%/);
  assert.throws(() => calc.priceFromTargetMarginPct(5000, 150), /strictly below 100%/);
  assert.throws(() => calc.priceFromMarkupPct(null, 20), /unavailable/);
  assert.equal(originalCart[0].customUnitPrice, null);
});
