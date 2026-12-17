const fs = require('node:fs'),
  path = require('node:path');
const { pageFor, capture, sizes, paths, output: base, reference, expo, chromium } = require('./pair.cjs');
const assert = require('node:assert/strict');
const states = process.argv.includes('--states');
const output = states ? path.join(base, 'states') : base;
const widths = (process.env.QA_WIDTHS || (states ? '1440,390' : '1440,390,1280,768,320'))
  .split(',')
  .map(Number);
const routes = process.env.QA_PATHS?.split(',') || paths;
const screens = states
  ? require('./scenarios.cjs').filter((s) => routes.includes(s.path))
  : routes.map((path) => ({ path }));
const themes = (process.env.QA_THEMES || (states ? 'light' : 'light,dark')).split(',');
const rows = [],
  issues = [];
const { PNG } = require('pngjs');
// Precompute the overlay so opening index.html locally needs no HTTP server
// or permission to read file:// images through a browser canvas.
function comparePixels(name, result) {
  const [a, b] = result.map((r) => PNG.sync.read(fs.readFileSync(path.join(output, r.file))));
  assert.equal(a.width, b.width);
  const out = new PNG({ width: a.width, height: Math.max(a.height, b.height) });
  let count = 0;
  const left = a.data,
    right = b.data,
    pixels = out.data;
  for (let i = 0; i < pixels.length; i += 4) {
    if (
      i >= left.length ||
      i >= right.length ||
      Math.abs(left[i] - right[i]) > 24 ||
      Math.abs(left[i + 1] - right[i + 1]) > 24 ||
      Math.abs(left[i + 2] - right[i + 2]) > 24 ||
      Math.abs(left[i + 3] - right[i + 3]) > 24
    ) {
      count++;
      pixels[i] = 228;
      pixels[i + 1] = 43;
      pixels[i + 2] = 101;
      pixels[i + 3] = 255;
    } else {
      pixels[i] = left[i];
      pixels[i + 1] = left[i + 1];
      pixels[i + 2] = left[i + 2];
      pixels[i + 3] = 85;
    }
  }
  const file = name + '-diff.png';
  fs.writeFileSync(path.join(output, file), PNG.sync.write(out, { deflateLevel: 2 }));
  return { file, changed: count, total: out.width * out.height };
}
function publish() {
  const data = JSON.stringify(rows, null, 2);
  fs.writeFileSync(path.join(output, 'comparisons.json'), data);
  fs.writeFileSync(path.join(output, 'issues.json'), JSON.stringify(issues, null, 2));
  fs.writeFileSync(
    path.join(output, 'index.html'),
    fs
      .readFileSync(path.join(__dirname, 'gallery.html'), 'utf8')
      .replace('/*DATA*/', () => data.replace(/</g, '\\u003c')),
  );
}
async function group(browser, width, theme) {
  assert(sizes[width] && ['light', 'dark'].includes(theme));
  const pair = await Promise.all([true, false].map((web) => pageFor(browser, web, width, theme === 'dark')));
  try {
    for (const screen of screens) {
      const route = screen.path + (screen.label ? ' · ' + screen.label : '');
      const name =
        (route === '/'
          ? 'root'
          : route
              .slice(1)
              .toLowerCase()
              .replace(/[^a-z0-9-]/g, '-')) +
        '-' +
        width +
        '-' +
        theme;
      try {
        const result = await Promise.all(
          pair.map(async ({ page, visit, errors, requests }, i) => {
            const current = await visit(screen.path, screen);
            const file = name + (i ? '-expo.png' : '-web.png');
            const shot = states ? await page.screenshot() : await capture(page);
            fs.writeFileSync(path.join(output, file), shot);
            const warnings = [...errors];
            if (current.overflow) warnings.push('Document overflow');
            if (
              !current.content ||
              /This page couldn.t load|Something went wrong|Unmatched Route|Page not found/.test(
                current.content,
              )
            )
              warnings.push('Render error');
            if (warnings.length) issues.push([file, ...warnings]);
            return { ...current, file, requests: [...requests], warnings };
          }),
        );
        if (result[0].route !== result[1].route)
          issues.push([name, 'Different destinations', ...result.map((r) => r.route)]);
        rows.push({ route, width, theme, result, diff: comparePixels(name, result) });
        console.log(name, ...result.map((r) => r.route + ' ' + r.total));
      } catch (error) {
        issues.push([name, error.message]);
        console.error(name, error.message);
      }
    }
  } finally {
    await Promise.all(pair.map((p) => p.page.close()));
  }
  publish();
}
async function checkGallery(browser) {
  // Use file:// to catch local-only failures such as a tainted canvas or missing screenshots.
  const { pathToFileURL } = require('node:url');
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  try {
    await page.goto(pathToFileURL(path.join(output, 'index.html')).href);
    await page.selectOption('#width', String(widths.at(-1)));
    await page.selectOption('#theme', themes.at(-1));
    await page.locator('#next').click();
    await page.locator('#diff').click();
    await page.locator('#delta').waitFor({ state: 'visible' });
    const loaded = await page.locator('main img').evaluateAll(async (images) => {
      await Promise.all(images.map((img) => img.decode()));
      return images.map((img) => img.naturalWidth);
    });
    assert.deepEqual(loaded, Array(3).fill(widths.at(-1)));
  } finally {
    await page.close();
  }
}
async function run() {
  for (const dir of [reference, expo])
    assert(fs.existsSync(path.join(dir, 'index.html')), 'Missing exported site in ' + dir);
  assert(screens.length, 'No matching screens');
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true });
  const queue = themes.flatMap((theme) => widths.map((w) => [w, theme]));
  try {
    await Promise.all(
      Array.from({ length: Math.min(queue.length, 3) }, async () => {
        while (queue.length) await group(browser, ...queue.shift());
      }),
    );
    if (!issues.length) await checkGallery(browser);
  } finally {
    await browser.close();
    publish();
  }
  console.log(rows.length + ' pairs at ' + output);
  if (issues.length) {
    console.error(JSON.stringify(issues, null, 2));
    process.exitCode = 1;
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
