// Runs against an exported Expo site with a local API fixture. No live records are touched.
const { chromium } = require('playwright-core');
const fs = require('node:fs'),
  path = require('node:path'),
  http = require('node:http'),
  assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || 'dist');
assert(fs.existsSync(path.join(root, 'index.html')), 'Export Expo Web first');
const server = http.createServer((req, res) => {
  const file = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://localhost').pathname));
  const f =
    file.startsWith(root + path.sep) && fs.statSync(file, { throwIfNoEntry: false })?.isFile()
      ? file
      : path.join(root, 'index.html');
  res.setHeader(
    'Content-Type',
    {
      '.css': 'text/css',
      '.html': 'text/html',
      '.js': 'application/javascript',
      '.png': 'image/png',
      '.ttf': 'font/ttf',
    }[path.extname(f)] || 'application/octet-stream',
  );
  fs.createReadStream(f).pipe(res);
});
const { responses, user, med } = require('./fixtures.cjs');
const staffSuite = process.argv.includes('--staff');
function workplaces(role) {
  const self = [
    'self.profile.read',
    'self.attendance.mark',
    'self.leaves.request',
    'self.salary.read',
    'self.payslip.download',
  ];
  const shop = {
    business_type: 'MEDICAL',
    name: 'River pharmacy',
    branch: 'High Street',
    branch_id: 'high',
    roles: [role === 'VIEWER' ? 'VIEWER' : 'CASHIER'],
    modules: [],
    pending: [],
    employee_id: 'staff',
    permissions: [
      'medical.inventory.read',
      ...self,
      ...(role === 'VIEWER' ? [] : ['medical.pos.operate', 'medical.tasks']),
    ],
  };
  const ward = {
    business_type: 'HOSPITAL',
    business_id: 'hospital',
    name: 'River Hospital',
    branch: 'Main wing',
    branch_id: 'main',
    roles: [role === 'STAFF' ? 'NURSE' : role],
    employee_id: 'staff',
    modules: ['outpatient', 'inpatient', 'acute'],
    pending: [],
    permissions: [
      ...self,
      ...(role === 'STAFF'
        ? ['clinical.chart', 'clinical.nursing', 'clinical.acute']
        : [
            'hospital.queue',
            'hospital.reception.operate',
            'hospital.billing',
            'hospital.reports.read',
            'hospital.collections',
          ]),
    ],
  };
  return {
    version: role,
    staff_workplaces:
      ownerSuite && role === 'OWNER'
        ? [
            {
              ...ward,
              roles: ['DOCTOR'],
              permissions: [...self, 'hospital.doctor.operate', 'clinical.chart'],
            },
          ]
        : undefined,
    workplaces: role === 'STAFF' ? [ward, shop] : [role === 'RECEPTIONIST' || role === 'OWNER' ? ward : shop],
  };
}
const ownerSuite = process.argv.includes('--owner');
const { checkSidebar } = require('./sidebar-smoke.cjs');
const { fixtures, checkOwner } = require('./owner-smoke.cjs');
const errors = [],
  writes = [];
const routes = require('./web-reference.json').routes.map((p) => p.replace(':id', 'test'));
const aliases = {
  '/': '/login',
  '/admin': '/admin/dashboard',
  '/pos': '/billing/new',
  '/sales': '/billing',
  '/patients': '/customers',
  '/purchases/add': '/purchases/new',
};

async function run() {
  const browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || 'chrome',
    headless: true,
  });
  try {
    const phone = process.argv.includes('--phone') || process.env.QA_PHONE === '1';
    const viewport = phone
      ? { width: process.argv.includes('--sidebar') ? 360 : 390, height: 844 }
      : { width: 1440, height: 920 };
    const page = await browser.newPage({
      serviceWorkers: 'block',
      viewport,
      hasTouch: phone,
      reducedMotion: 'reduce',
    });
    if (process.env.QA_SLOW_PHONE && phone) {
      const session = await page.context().newCDPSession(page);
      await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    }
    await page.routeWebSocket('**/*', (ws) => ws.close());
    page.setDefaultTimeout(6000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !m.text().includes('Failed to load resource'))
        errors.push(m.text().slice(0, 200));
    });
    let failSale = false;
    let droppedKey;
    const site = 'http://127.0.0.1:' + server.address().port;
    await page.route('**/*', async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      if (url.origin === site && !url.pathname.startsWith('/api/')) return route.continue();
      const p = url.pathname.replace(/^.*\/api\//, '/');
      if (request.method() === 'OPTIONS')
        return route.fulfill({
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-headers': '*',
            'access-control-allow-methods': '*',
          },
        });
      if (request.method() !== 'GET') writes.push([p, request.postData()]);
      if (ownerSuite && request.method() === 'POST' && ['/owner/employees', '/owner/hospitals/hospital/doctors'].includes(p)) {
        const { password, invite_auth_user } = request.postDataJSON();
        return route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          json: { data: { user_id: 'new-user', login_created: !!password, invitation: { sent: !!invite_auth_user } } },
        });
      }
      if (ownerSuite && request.method() === 'PUT' && p === '/owner/employees/staff') {
        return route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          json: { data: { ...fixtures[p], login_updated: true, login_setup_required: false } },
        });
      }
      if (p === '/counter/quote' && request.method() === 'POST') {
        // Checkout waits for the server quote. The fixture sells one batch at MRP.
        const { items, discount = 0 } = request.postDataJSON();
        const lines = items.map((item, index) => {
          const gross = Math.round(med.medicine_batches[0].mrp * item.quantity * 100);
          return {
            name: med.name, batch: item.batch_id, quantity: item.quantity,
            available: med.total_stock, version: 'qa', mode: 'RETAIL', gst: med.gst_rate,
            list: gross, gross, total: gross - (index === 0 ? Math.round(discount * 100) : 0),
          };
        });
        return route.fulfill({
          headers: { 'access-control-allow-origin': '*' },
          json: { data: { lines } },
        });
      }
      if (p === '/sales' && request.method() === 'POST' && failSale) {
        droppedKey = request.headers()['x-idempotency-key'];
        return route.abort('failed');
      }
      if (p === '/sales/recover' && request.method() === 'POST') {
        const matched = droppedKey && droppedKey === request.headers()['x-idempotency-key'];
        return route.fulfill({
          status: matched ? 200 : 409,
          json: { data: { status: matched ? 'cancelled' : 'unknown' } },
          headers: { 'access-control-allow-origin': '*' },
        });
      }
      if (p === '/employee/profile' && !ownerSuite) {
        return route.fulfill({
          status: 404,
          json: { error: 'Employee profile not linked to your account' },
          headers: { 'access-control-allow-origin': '*' },
        });
      }
      const body =
        p === '/hospital/reception/context'
          ? {
              data: {
                hospitals: [{ id: 'hospital', name: 'River Hospital' }],
                branches: [{ id: 'main', business_id: 'hospital', name: 'Main wing' }],
              },
            }
          : p === '/hospital/reception/dashboard'
            ? { data: { patient_statistics: {}, doctor_statistics: {}, collection_statistics: {} } }
            : p === '/auth/access'
              ? { data: workplaces(user.role) }
              : p === '/hospital/clinical/worklist'
                ? {
                    data: {
                      visits: [
                        {
                          id: 'visit-1',
                          patient_code: 'QA-101',
                          full_name: 'Example Patient',
                          visit_number: 'V-1',
                          visit_status: 'REGISTERED',
                          visit_date: '2026-12-18',
                          assigned: true,
                        },
                      ],
                    },
                  }
                : p === '/owner/roles/catalogue'
                  ? {
                      data: {
                        permissions: {
                          HOSPITAL: ['hospital.queue', 'hospital.billing', 'hospital.records', 'hospital.assign'],
                          MEDICAL: ['medical.pos.operate'],
                        },
                        custom: [],
                        credentials: [],
                        modules: [],
                      },
                    }
                  : ownerSuite && Object.hasOwn(fixtures, p)
                    ? { data: fixtures[p] }
                    : p === '/sales' && request.method() === 'POST'
                      ? { data: { id: 'receipt' } }
                      : responses[p];
      await route.fulfill({
        json: body || { data: [], pagination: { total: 0, totalPages: 1 } },
        headers: { 'access-control-allow-origin': '*' },
      });
    });
    await page.addInitScript(() => {
      window.print = () => {
        if (window !== window.top) window.top.qaReceipt = document.body.innerText;
      };
    });
    page.on('requestfailed', (request) => {
      if (request.resourceType() === 'script')
        errors.push('Missing script ' + new URL(request.url()).pathname);
    });
    const screenshots = new Map();
    async function visit(p, expected = aliases[p] || p.split('?')[0]) {
      await page.goto(site + p, { waitUntil: 'domcontentloaded' });
      await page
        .locator('body')
        .getByText(/.{3}/)
        .first()
        .waitFor({ state: 'attached', timeout: 4000 })
        .catch(() => {});
      await page.waitForTimeout(process.env.QA_SLOW_PHONE && phone ? 1400 : 430);
      if (new URL(page.url()).pathname !== expected)
        errors.push(p + ' expected ' + expected + ', received ' + new URL(page.url()).pathname);
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2))
        errors.push('Page overflow ' + p);
      const s = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
      console.log(p, page.url().slice(site.length), s.slice(-110));
      if (/Page not found|Something went wrong|This page couldn|Unmatched Route/.test(s) || !s.length)
        errors.push('Invalid page ' + p);
      if (process.env.QA_SHOTS) {
        const slug =
          p === '/'
            ? 'root'
            : p
                .slice(1)
                .split('?')[0]
                .replace(/[^a-zA-Z0-9_-]+/g, '-');
        const key = slug + '-' + page.viewportSize().width;
        const index = (screenshots.get(key) || 0) + 1;
        screenshots.set(key, index);
        await page.screenshot({
          path: path.join(process.env.QA_SHOTS, key + (index === 1 ? '' : '-' + index) + '.png'),
        });
      }
    }
    await visit('/');
    await page.getByText('Welcome back', { exact: true }).waitFor();
    async function login(role = 'OWNER', clinic = false) {
      user.role = role;
      await page.evaluate(
        ({ u, clinic }) => {
          if (clinic)
            sessionStorage.setItem('medpos-view', JSON.stringify({ id: 'test', name: 'Test Pharmacy' }));
          else sessionStorage.removeItem('medpos-view');
          localStorage.setItem(
            'med_pos_session_v2',
            JSON.stringify({ accessToken: 'fixture', refreshToken: 'fake' }),
          );
          localStorage.setItem('med_pos_user', JSON.stringify({ ...u, clinicId: 'test' }));
        },
        { u: user, clinic },
      );
    }
    const btn = (label) => page.getByRole('button', { name: label, exact: true }).last();
    const count = (path) => writes.filter(([p]) => p === path).length;
    const last = (path) => JSON.parse(writes.findLast(([p]) => p === path)[1]);
    if (process.argv.includes('--sidebar')) {
      await checkSidebar({ page, visit, login, btn });
      assert.deepEqual([...new Set(errors)], []);
      console.log('Workspace isolation browser checks passed');
      return;
    }
    if (staffSuite) {
      await login('STAFF');
      for (const width of [360, 768, 1440]) {
        await page.setViewportSize({ width, height: 850 });
        await visit('/work');
        await page.getByText('Nursing station', { exact: true }).first().waitFor();
        await visit('/work/nursing');
        await btn('Open visit').click();
        await btn('Add signed entry').click();
        await page
          .getByText(/Sign entry/)
          .first()
          .waitFor();
        await visit('/work/icu');
      }
      await visit('/billing/new', '/403');
      await visit('/owner/employees', '/403');
      await visit('/work');
      await btn('Choose workplace').click();
      await btn('River pharmacy · High Street').click();
      await page.waitForURL('**/dashboard');
      await page.getByText('Counter & stock tasks', { exact: true }).first().waitFor();
      await page.getByText('New sale', { exact: true }).last().click();
      await page.waitForURL('**/billing/new');
      assert.deepEqual([...new Set(errors)], []);
      await btn('Choose workplace').click();
      await btn('River Hospital · Main wing').click();
      await page.waitForURL('**/work');
      await page.getByText('Nursing station', { exact: true }).first().waitFor();
      assert.equal(await page.getByText('New sale', { exact: true }).count(), 0);
      await page.setViewportSize({ width: 360, height: 800 });
      await btn('More').click();
      await btn('Choose workplace').click();
      await btn('River pharmacy · High Street').click();
      await page.waitForURL('**/dashboard');
      await btn('More').click();
      await btn('Sign out').click();
      await page.waitForURL('**/login');
      await page.getByTestId('login-email').fill('qa@example.test');
      await page.getByTestId('login-password').fill('samplepass');
      await page.getByTestId('login-submit').click();
      await page.waitForURL('**/work');
      await page.getByText('Nursing station', { exact: true }).first().waitFor();
      assert.deepEqual([...new Set(errors)], []);
      console.log('Staff role browser checks passed');
      return;
    }
    if (ownerSuite) {
      await checkOwner({ page, visit, login, btn, count, last });
      assert.deepEqual([...new Set(errors)], []);
      console.log('Owner and self-service browser checks passed');
      return;
    }
    if (process.env.QA_PATHS) {
      await login('SUPER_ADMIN', true);
      for (const p of process.env.QA_PATHS.split(',')) await visit(p);
    } else {
      await visit('/dashboard', '/login');
      for (const p of ['/login', '/register', '/reset-password', '/403']) await visit(p);
      await visit('/settings/billing?merchant_order_id=clinic123', '/login');
      const clinicReturn = page.url();
      assert.equal(
        new URL(clinicReturn).searchParams.get('paymentReturn'),
        '/settings/billing?merchantOrderId=clinic123',
      );
      await visit('/payment-return?merchantOrderId=test');
      assert.equal(count('/subscriptions/verify-payment'), 0);
      await btn('Sign in').click();
      await page.waitForURL('**/login?*');
      if (process.argv.includes('--login') || process.env.QA_LOGIN) {
        await page.getByTestId('login-email').fill('qa@example.test');
        await page.getByTestId('login-password').fill('samplepass');
        await page.getByTestId('login-submit').click();
        await page.waitForURL('**/owner');
        assert.equal(count('/auth/v1/token'), 1);
      } else {
        await login();
        await visit('/payment-return?merchantOrderId=test', '/owner');
      }
      assert.equal(count('/subscriptions/verify-payment'), 1);
      assert.equal(last('/subscriptions/verify-payment').merchant_order_id, 'test');
      await visit(clinicReturn.slice(site.length), '/owner/billing');
      assert.equal(last('/subscriptions/verify-payment').merchant_order_id, 'clinic123');
      assert.equal(count('/subscriptions/verify-payment'), 2);
      await login('SUPER_ADMIN', true);
      for (const p of routes.filter(
        (x) =>
          !['/', '/login', '/register', '/reset-password', '/payment-return', '/403'].includes(x) &&
          !x.startsWith('/admin'),
      ))
        await visit(p);
      for (const p of ['/pos', '/sales', '/patients', '/purchases/add']) await visit(p);
      await login();
      await visit('/admin/users', '/403');
      await login('CASHIER');
      for (const p of ['/settings/import', '/settings/users', '/settings/billing']) await visit(p, '/403');
      await login('SUPER_ADMIN');
      for (const p of routes.filter((x) => x.startsWith('/admin'))) await visit(p);
      await visit('/admin/clinics');
      await btn('Impersonate').click();
      await page.waitForURL('**/dashboard');
      await btn('Exit clinic view').click();
      await page.waitForURL('**/admin/clinics');
      await checkSidebar({ page, visit, login, btn });
      await login('SUPER_ADMIN', true);
      for (const width of [320, 390, 768]) {
        await page.setViewportSize({ width, height: 840 });
        await page.evaluate(
          (dark) =>
            localStorage.setItem(
              'nexsyrus_ui_preferences_v1',
              JSON.stringify({ isDark: dark, glassMode: 'adaptive' }),
            ),
          width === 390,
        );
        for (const p of ['/dashboard', '/inventory', '/billing/new']) await visit(p);
      }
      await page.setViewportSize(phone ? viewport : { width: 1280, height: 860 });
    }
    if (!process.env.QA_PATHS || process.env.QA_ACTIONS) {
      await visit('/billing/new');
      await page.getByTestId('medicine-search').fill('qa');
      await page.getByText('QA medicine', { exact: true }).first().click();
      await page.getByTestId('confirm-sale').click();
      await page.waitForFunction(() => window.qaReceipt?.includes('QA100'));
      const receipt = await page.evaluate(() => window.qaReceipt);
      assert.match(receipt, /QA medicine/);
      assert.match(receipt, /₹100.00/);
      assert.equal(count('/sales'), 1);
      assert.equal(last('/sales').price_includes_tax, true);
      assert.equal(last('/sales').paid_amount, 100);
      assert.equal(last('/sales').items[0].batch_id, med.medicine_batches[0].id);
      for (const kind of ['customer', 'supplier']) {
        await visit('/' + kind + 's');
        await btn('Add ' + kind).click();
        await page.getByLabel(/^(Company name|Name) \*$/).fill('Example Ltd');
        await page.getByLabel(/^Phone/).fill('9000000000');
        await btn('Save ' + kind).click();
        await page.waitForTimeout(300);
        assert.equal(last('/' + kind + 's').phone, '9000000000');
      }
      await visit('/settings/import');
      await btn('customers').click();
      await btn('Next').click();
      const chooser = page.waitForEvent('filechooser');
      await btn('Choose CSV').click();
      await (
        await chooser
      ).setFiles({
        name: 'sample.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from('name,phone\nSample,9000000000\n'),
      });
      await btn('Continue').click();
      assert.equal(count('/bulk/customers'), 0);
      await btn('Confirm import').click();
      await page.waitForTimeout(300);
      assert.equal(last('/bulk/customers').customers.length, 1);
      const input = (name) => page.getByLabel(name, { exact: true }).last();
      const type = async (pairs) => {
        for (const [key, value] of pairs) await input(key).fill(value);
      };
      const selectProduct = async () => {
        await page.getByTestId('medicine-search').last().fill('9876543210');
        await page.getByText('QA medicine', { exact: true }).last().click();
      };
      await visit('/purchases/new');
      await page.keyboard.press('F4');
      await btn('QA Supplier').click();
      await input('Supplier invoice number').fill('B101');
      await page.keyboard.press('F6');
      await btn('Add item').waitFor();
      await selectProduct();
      await type([
        ['Batch number', 'A1'],
        ['Expiry date', '2030-01-01'],
        ['Quantity', '2'],
        ['Cost price (₹)', '70'],
        ['MRP (₹)', '100'],
      ]);
      await btn('Add item').click();
      await btn('Edit QA medicine').waitFor();
      await page.keyboard.press('F12');
      await btn('View purchases').waitFor();
      assert.equal(last('/purchases').supplier_id, 'vendor');
      assert.equal(last('/purchases').items[0].quantity, 2);
      assert.equal(count('/purchases'), 1);
      await visit('/inventory');
      await page.keyboard.press('F6');
      await selectProduct();
      await type([
        ['Batch number', 'B1'],
        ['Expiry', '2030-02-01'],
        ['Quantity', '4'],
        ['Cost', '30'],
        ['MRP', '60'],
      ]);
      await page.getByText(/New batches use MRP/).waitFor();
      await btn('Save & add stock').click();
      await page.waitForTimeout(350);
      assert.equal(last('/purchases').items[0].batch_number, 'B1');
      assert.equal(last('/purchases').items[0].mrp, 60);
      await visit('/settings');
      await input('UPI ID').fill('pharmacy@upi');
      await btn('Save UPI ID').click();
      await page.waitForTimeout(300);
      assert.equal(last('/clinics/me').upi_vpa, 'pharmacy@upi');
      await visit('/reports');
      await btn('Choose From date').click();
      await btn('Next month').click();
      await btn('Previous month').click();
      await btn('Today').click();
      assert.equal(
        await input('From date').inputValue(),
        await page.evaluate(() => {
          const d = new Date();
          return [
            d.getFullYear(),
            String(d.getMonth() + 1).padStart(2, '0'),
            String(d.getDate()).padStart(2, '0'),
          ].join('-');
        }),
      );
      await input('To date').fill(await input('From date').inputValue());
      await btn('Generate report').click();
      await btn('Export CSV').waitFor();
      const download = page.waitForEvent('download');
      await btn('Export CSV').click();
      assert.ok((await download).suggestedFilename().endsWith('.csv'));
      await visit('/prescriptions');
      await btn('Claim').click();
      await btn('Review').click();
      await btn('Verify prescription').click();
      await page.waitForTimeout(300);
      assert.equal(count('/prescriptions/test/claim'), 1);
      assert.equal(last('/prescriptions/test/verify').item_updates[0].prescribedQuantity, 2);
      await visit('/dashboard');
      await btn('Open account ID').click();
      await btn('Flip account ID').click();
      await page.getByText('Account details', { exact: true }).waitFor();
      await btn('Close').click();
      await btn('Search workspace pages').click();
      await page.getByPlaceholder('Search workspace pages').fill('new invoice');
      await page.keyboard.press('Enter');
      await page.waitForURL('**/billing/new');
      await page.setViewportSize({ width: 390, height: 844 });
      await selectProduct();
      await btn('Increase').click();
      await input('Bill discount').fill('20');
      await page.getByRole('radio', { name: 'Credit' }).click();
      assert.equal(await page.getByTestId('confirm-sale').isDisabled(), true);
      await page.getByTestId('customer-search').fill('QA');
      await btn('QA Customer · 9000000000').click();
      await page
        .getByText(/This bill exceeds/)
        .first()
        .waitFor();
      await input('Received now').fill('105');
      await page.getByTestId('confirm-sale').click();
      await page.waitForTimeout(400);
      assert.equal(last('/sales').payment_mode, 'credit');
      assert.equal(last('/sales').paid_amount, 105);
      assert.equal(last('/sales').discount, 20);
      assert.equal(last('/sales').items[0].discount_pct, 0);
      assert.equal(count('/sales'), 2);
      await selectProduct();
      failSale = true;
      await page.getByTestId('confirm-sale').click();
      await page.getByTestId('recover-sale').waitFor();
      assert.ok(droppedKey, 'interrupted checkout must carry a request key');
      await page.keyboard.press('Control+Enter');
      assert.equal(await page.getByTestId('confirm-sale').count(), 0);
      await page.getByTestId('recover-sale').click();
      await page.getByTestId('confirm-sale').waitFor();
      assert.equal(count('/sales/recover'), 1);
      assert.equal(count('/sales'), 3, 'a dropped sale response must not replay a write');
      assert.ok(
        await page.getByText('QA medicine', { exact: true }).last().isVisible(),
        'failed sale keeps cart',
      );
      await login('VIEWER');
      await visit('/billing/new', '/403');
      await page.keyboard.press('Control+Enter');
      await page.waitForTimeout(300);
      assert.equal(count('/sales'), 3, 'keyboard shortcuts cannot bypass role checks');
    }
    assert.deepEqual([...new Set(errors)], []);
    console.log('Browser checks passed');
  } finally {
    await browser.close();
  }
}
server.listen(0, '127.0.0.1', () =>
  run()
    .catch((err) => {
      console.error(err, errors.slice(0, 5));
      process.exitCode = 1;
    })
    .finally(() => server.close()),
);
