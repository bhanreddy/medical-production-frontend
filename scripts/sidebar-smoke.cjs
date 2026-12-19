const assert = require('node:assert/strict');

async function checkSidebar({ page, visit, login, btn }) {
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  const link = (name) => nav.getByRole('link', { name, exact: true });
  const viewport = page.viewportSize();
  const phone = viewport.width < 760;
  async function openMenu() {
    if (phone) await btn('More').click();
    await nav.waitFor();
  }
  async function ownerOnly() {
    await openMenu();
    await link('Employees').waitFor();
    for (const name of ['Medical POS', 'Hospital Reception', 'Billing', 'Workspaces', 'My workspace'])
      assert.equal(await link(name).count(), 0);
    assert.equal(await btn('Choose workplace').count(), 0);
    assert.ok(
      await nav.locator('a').evaluateAll((links) => links.every((a) => a.pathname.startsWith('/owner'))),
    );
  }
  await login();
  await visit('/', '/owner');
  await ownerOnly();
  if (process.env.QA_SHOTS)
    await page.screenshot({
      path: require('node:path').join(process.env.QA_SHOTS, 'owner-menu-' + viewport.width + '.png'),
    });
  if (phone) {
    assert.ok((await link('Employees').boundingBox()).height >= 44);
    await page.keyboard.press('Escape');
    await nav.waitFor({ state: 'hidden' });
  } else {
    await btn('Workforce').click();
    await link('Attendance').click();
    await page.waitForURL('**/owner/attendance');
    assert.equal(await link('Attendance').getAttribute('aria-current'), 'page');
    await btn('Collapse sidebar').click();
    await btn('Finance pages').click();
    await page.getByRole('link', { name: 'Owner reports', exact: true }).click();
    await page.waitForURL('**/owner/reports');
    assert.equal(await btn('Finance pages').getAttribute('aria-current'), 'location');
    await btn('Expand sidebar').click();
    await link('Owner reports').waitFor();
    await page.setViewportSize({ width: 768, height: 840 });
    const main = page.locator('#medpos-main');
    await btn('Expand sidebar').waitFor();
    const before = await main.boundingBox();
    await btn('Expand sidebar').click();
    await btn('Close navigation').waitFor();
    assert.equal((await main.boundingBox()).width, before.width);
    await btn('Close navigation').click();
    await page.setViewportSize(viewport);
  }
  await btn('Search workspace pages').click();
  await page.getByPlaceholder('Search workspace pages').fill('New invoice');
  await page.getByText('No matching pages').waitFor();
  await btn('Close').click();
  for (const p of ['/dashboard', '/work']) await visit(p, '/owner');
  for (const p of [
    '/hospital',
    '/hospital/queue',
    '/employee',
    '/work/shop',
    '/billing/new',
    '/inventory',
    '/settings/users',
  ])
    await visit(p, '/403');

  await login('CASHIER');
  await visit('/', '/dashboard');
  await openMenu();
  await link('Billing').waitFor();
  assert.equal(await link('Employees').count(), 0);
  assert.equal(await link('Reception dashboard').count(), 0);
  await visit('/hospital', '/403');
  await visit('/owner', '/403');
  await login('RECEPTIONIST');
  await visit('/', '/hospital');
  await openMenu();
  await link('Queue & tokens').waitFor();
  assert.equal(await link('Billing').count(), 0);
  await visit('/billing/new', '/403');
  await visit('/owner/employees', '/403');
  await login();
  await visit('/login', '/owner');
  await ownerOnly();
  await btn('Sign out').click();
  await page.waitForURL('**/login');
  await page.getByTestId('login-email').fill('qa@example.test');
  await page.getByTestId('login-password').fill('samplepass');
  await page.getByTestId('login-submit').click();
  await page.waitForURL('**/owner');
  await ownerOnly();
}
module.exports = { checkSidebar };
