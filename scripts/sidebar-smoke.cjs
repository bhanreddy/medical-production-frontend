const assert = require('node:assert/strict');

async function checkSidebar({ page, visit, login, btn }) {
  const nav = page.getByRole('navigation', { name: 'Workspace navigation' });
  const link = (name) => nav.getByRole('link', { name, exact: true });
  const viewport = page.viewportSize();
  await login();
  await visit('/dashboard');
  if (viewport.width < 760) {
    await btn('More').tap();
    await btn('Close navigation').waitFor();
    assert.ok((await link('Billing').boundingBox()).height >= 44);
    await page.keyboard.press('Escape');
    await nav.waitFor({ state: 'hidden' });
    await btn('More').tap();
    await link('Owner workspace').tap();
    await page.waitForURL('**/owner');
    await nav.waitFor({ state: 'hidden' });
    await btn('More').tap();
    await link('Medical POS').tap();
    await page.waitForURL('**/dashboard');
    await nav.waitFor({ state: 'hidden' });
    return;
  }

  await btn('People').click();
  assert.equal(await btn('People').getAttribute('aria-expanded'), 'false');
  assert.equal(await link('Customers').count(), 0);
  await page.keyboard.press('F5');
  await page.waitForURL('**/customers');
  assert.equal(await link('Customers').getAttribute('aria-current'), 'page');
  await btn('Collapse sidebar').click();
  await btn('Finance pages').click();
  await page.getByRole('link', { name: 'Reports', exact: true }).click();
  await page.waitForURL('**/reports');
  assert.equal(await btn('Finance pages').getAttribute('aria-current'), 'location');
  await btn('Expand sidebar').click();
  assert.equal(await link('Reports').getAttribute('aria-current'), 'page');

  await visit('/settings/clinic');
  assert.equal(await link('Settings').getAttribute('aria-current'), 'page');
  const box = await link('Settings').boundingBox();
  assert.ok(box.y + box.height <= (await btn('Sign out').boundingBox()).y);
  await page.setViewportSize({ width: 768, height: 840 });
  await btn('Expand sidebar').waitFor();
  const main = page.locator('#medpos-main');
  const before = await main.boundingBox();
  await btn('Expand sidebar').click();
  await btn('Close navigation').waitFor();
  assert.equal((await main.boundingBox()).width, before.width);
  await btn('Close navigation').click();
  await page.setViewportSize(viewport);

  await login('CASHIER');
  await visit('/dashboard');
  await link('Dashboard').waitFor();
  assert.equal(await link('Import data').count(), 0);
  assert.equal(await link('Owner workspace').count(), 0);
}

module.exports = { checkSidebar };
