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
