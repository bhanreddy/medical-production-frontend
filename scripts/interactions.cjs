// Run against the same exported sites and mock routes as compare.cjs.
const assert = require('node:assert/strict');
const { chromium, pageFor, output } = require('./pair.cjs');
const path = require('node:path'),
  fs = require('node:fs');
const dashboard = [
  ['.dashboard-quick-actions a', '[data-testid^=quick-][href]', 4],
  ['.dashboard-metric-link', '[data-testid^=metric-][href]', 2],
  ['.dashboard-sale', 'a[aria-label^="PH-"]', 1],
  ['.dashboard-stock-visual', 'a[aria-label="Open inventory overview"]', 1],
  [
    '.attention-item',
    'a[aria-label^="Low stock"],a[aria-label^="Expiring soon"],a[aria-label^="Reorder queue"]',
    3,
  ],
  ['.dashboard-stock-shortcuts a', '[data-testid^=stock-link-][href]', 3],
];
async function sample(page, locator, web, login = false) {
  const element = web ? locator : locator.locator('[data-testid$="-fill"]');
  const read = () =>
    element.evaluate((el, web) => {
      const css = getComputedStyle(el);
      return {
        progress: web ? parseFloat(css.backgroundSize) / 100 : el.offsetWidth / el.parentElement.clientWidth,
        duration: css.transitionDuration,
      };
    }, web);
  await page.mouse.move(1, 1);
  await locator.scrollIntoViewIfNeeded();
  await page.waitForTimeout(340);
  assert.equal((await read()).progress, 0);
  await locator.hover();
  const frames = [];
  for (const delay of [50, 55, 55, 190]) {
    await page.waitForTimeout(delay);
    frames.push(await read());
  }
  assert.ok(frames[0].duration.includes(login ? '0.22s' : '0.28s'));
  assert.ok(
    frames.some((f) => f.progress > 0 && f.progress < 1),
    'animated fill must pass through a partial state',
  );
  assert.ok(frames.at(-1).progress > 0.98);
  await page.mouse.move(1, 1);
  await page.waitForTimeout(340);
  assert.equal((await read()).progress, 0);
  return frames;
}
async function run() {
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true });
  const frames = {};
  try {
    for (const web of [true, false]) {
      const side = web ? 'web' : 'expo';
      const { page, visit, errors, requests } = await pageFor(browser, web, 1440, false, true);
      await visit('/login');
      frames[side + 'Login'] = await sample(
        page,
        web ? page.locator('.login-submit--sign-in') : page.getByTestId('login-submit'),
        web,
        true,
      );
      await visit('/dashboard');
      assert.deepEqual(errors, []);
      frames[side + 'QuickAction'] = await sample(page, page.locator(dashboard[0][web ? 0 : 1]).first(), web);
      frames[side + 'StockShortcut'] = await sample(
        page,
        page.locator(dashboard.at(-1)[web ? 0 : 1]).first(),
        web,
      );
      for (const [ref, rn, count] of dashboard) {
        const cards = page.locator(web ? ref : rn);
        assert.equal(await cards.count(), count, web ? ref : rn);
        const targets = await cards.evaluateAll((items) => items.map((a) => a.getAttribute('href')));
        if (web) frames[ref] = targets;
        else assert.deepEqual(targets, frames[ref], ref);
        for (let i = 0; i < count; i++) {
          const card = cards.nth(i);
          await card.hover();
          assert.equal(await card.evaluate((e) => e.matches(':hover')), true);
          const border = {
            '.dashboard-metric-link': 'rgb(170, 190, 248)',
            '.attention-item': 'rgb(178, 196, 245)',
            '.dashboard-stock-visual': 'rgb(158, 181, 244)',
          }[ref];
          if (border) {
            const target = web && ref === '.dashboard-metric-link' ? card.locator('.dashboard-card') : card;
            await page.waitForFunction(
              ([el, color]) => getComputedStyle(el).borderTopColor === color,
              [await target.elementHandle(), border],
            );
          } else if (ref.includes('quick-actions') || ref.includes('stock-shortcuts')) {
            await page.waitForFunction(
              ([el, web]) =>
                web
                  ? parseFloat(getComputedStyle(el).backgroundSize) > 99
                  : el.querySelector('[data-testid$="-fill"]').offsetWidth >= el.clientWidth - 1,
              [await card.elementHandle(), web],
            );
          }
        }
      }
      const quick = page.locator(dashboard[0][web ? 0 : 1]).first();
      await page.mouse.move(0, 0);
      await page.keyboard.press('Tab');
      await quick.focus();
      assert.equal(await quick.evaluate((n) => n.matches(':focus-visible')), true);
      await page.keyboard.press('Enter');
      await page.waitForURL('**/billing/new');
      await visit('/reports');
      const cards = page.locator(web ? '.report-option' : '[data-testid^=report-]');
      assert.equal(await cards.count(), 5);
      const card = cards.nth(1);
      const border = () => card.evaluate((n) => getComputedStyle(n).borderColor);
      await page.mouse.move(0, 0);
      const original = await border();
      await card.hover();
      await page.waitForTimeout(230);
      assert.notEqual(await border(), original);
      await card.click({ position: { x: 12, y: 13 } });
      await page.waitForTimeout(230);
      assert.match(await card.evaluate((n) => getComputedStyle(n).backgroundColor), /rgb\(36, 87, 230\)/);
      await page.getByRole('button', { name: /generate report/i }).click();
      await page.waitForFunction(() => document.body.innerText.toLowerCase().includes('generated'));
      const sent = requests.find((r) => r[1] === '/reports/gst-purchases');
      assert.ok(sent);
      const params = Object.fromEntries(new URLSearchParams(sent[2]));
      if (web) frames.reportQuery = params;
      else assert.deepEqual(params, frames.reportQuery);
      assert.deepEqual(errors, []);
      await page.close();
    }
    const { page, visit, errors } = await pageFor(browser, false, 1440, false, true);
    // Verify actual RN activations, including links with filter parameters.
    for (const [ref, rn] of dashboard) {
      for (const [i, destination] of frames[ref].entries()) {
        await visit('/dashboard');
        await page.locator(rn).nth(i).click();
        await page.waitForURL((url) => url.pathname + url.search === destination, { timeout: 5000 });
        assert.deepEqual(errors, []);
      }
    }
    await visit('/dashboard');
    const chartPoint = page.getByTestId('revenue-point-0');
    await chartPoint.scrollIntoViewIfNeeded();
    await page.waitForTimeout(550);
    const chartLayout = () =>
      chartPoint.evaluate((el) => [
        el.offsetWidth,
        el.offsetHeight,
        el.parentElement.parentElement.offsetTop,
      ]);
    const original = await chartLayout();
    await chartPoint.hover();
    await page.waitForTimeout(160);
    assert.deepEqual(await chartLayout(), original, 'Tooltip moved the chart');
    await page.waitForFunction(() => document.body.innerText.includes('17 invoices'));
    await page.getByRole('button', { name: 'Open notifications' }).click();
    await page.getByRole('button', { name: /^Low stock,/ }).click();
    await page.waitForURL('**/inventory?focus=low_stock');
    assert.deepEqual(errors, []);
    await visit('/register');
    await require('./scenarios.cjs')
      .find((s) => s.path === '/register')
      .open(page);
    for (const [i, value] of ['Example Owner', 'owner@example.test', 'fixture-pass'].entries())
      await page.locator('input:visible').nth(i).fill(value);
    await page.getByRole('button', { name: 'Create workspace' }).click();
    await page.getByText('Workspace Ready!').waitFor();
    await page.getByRole('button', { name: 'Go to Login Screen' }).click();
    await page.waitForURL('**/login');
    assert.deepEqual(errors, []);
    await visit('/inventory/expiry-recall');
    await page.getByRole('button', { name: 'Pause illustrations' }).click();
    const transform = () =>
      page
        .getByTestId('expiry-art')
        .evaluate((el) => [getComputedStyle(el).opacity, getComputedStyle(el).transform]);
    await page.waitForTimeout(150);
    const still = await transform();
    await page.waitForTimeout(520);
    assert.deepEqual(await transform(), still);
    await page.getByRole('button', { name: 'Resume illustrations' }).click();
    await page.waitForTimeout(1030);
    assert.notDeepEqual(await transform(), still);
    await visit('/inventory/command-center');
    const toggle = page.getByRole('button', { name: 'Batches for QA medicine' });
    await toggle.click();
    await page.getByText('A1', { exact: true }).first().waitFor();
    await toggle.click();
    await page.getByText('A1', { exact: true }).first().waitFor({ state: 'hidden' });
    await visit('/dashboard');
    await page.getByRole('button', { name: 'Collapse sidebar' }).click();
    await page.getByRole('button', { name: 'Expand sidebar' }).click();
    await page.getByRole('button', { name: 'Switch to dark mode' }).click();
    await page.getByRole('button', { name: 'Switch to light mode' }).click();
    await page.getByRole('button', { name: 'Switch to dark mode' }).waitFor();
    assert.deepEqual(errors, []);
    const phone = await pageFor(browser, false, 390, false, true);
    await phone.visit('/dashboard');
    const highlight = phone.page.getByTestId('dock-highlight');
    const home = await highlight.boundingBox();
    const stock = await phone.page.getByRole('button', { name: 'Stock', exact: true }).boundingBox();
    await phone.page.getByTestId('quick-1').tap();
    await phone.page.waitForURL('**/inventory');
    await phone.page.waitForFunction(
      ([el, x]) => Math.abs(el.getBoundingClientRect().x - x) < 1,
      [await highlight.elementHandle(), stock.x],
    );
    await phone.page.goBack();
    await phone.page.waitForTimeout(450);
    assert.ok(Math.abs((await highlight.boundingBox()).x - home.x) < 1);
    assert.equal(await phone.page.getByTestId('quick-1-fill').evaluate((n) => n.offsetWidth), 0);
    assert.deepEqual(phone.errors, []);
    const reduced = await pageFor(browser, false, 1440, false, false);
    await reduced.visit('/dashboard');
    await reduced.page.getByRole('button', { name: 'Switch to dark mode' }).click();
    assert.equal(
      await reduced.page.evaluate(() => document.getAnimations().some((a) => a.transitionProperty === 'background-color')),
      false,
    );
    await reduced.page.getByTestId('quick-0').hover();
    assert.equal(
      await reduced.page.getByTestId('quick-0-fill').evaluate((n) => getComputedStyle(n).transitionDuration),
      '0s',
    );
    fs.mkdirSync(output, { recursive: true });
    fs.writeFileSync(path.join(output, 'interactions.json'), JSON.stringify(frames, null, 2));
    console.log('Interaction checks passed');
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
