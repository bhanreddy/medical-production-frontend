const { chromium } = require('playwright-core'),
  fs = require('fs'),
  path = require('path');
const { responses, user, session } = require('./fixtures.cjs');
const paths = require('./web-reference.json').routes.map((x) => x.replace(':id', 'test'));
const pub = ['/', '/403', '/login', '/register', '/reset-password', '/payment-return'];
const { PNG } = require('pngjs');
const sizes = { 1440: 920, 1280: 800, 768: 1024, 390: 844, 320: 740 };
const output = path.resolve(process.env.QA_OUT || '.expo/comparison');
const reference = path.resolve(process.env.QA_WEB_DIR || '.expo/paired/web'),
  expo = path.resolve(process.env.QA_EXPO_DIR || '.expo/paired/expo');
const fonts = Object.fromEntries(
  ['400Regular', '500Medium', '600SemiBold', '700Bold'].map((key) => [
    key,
    require.resolve('@expo-google-fonts/plus-jakarta-sans/' + key + '/PlusJakartaSans_' + key + '.ttf'),
  ]),
);
async function pageFor(browser, web, width, dark = false, motion = false) {
  const page = await browser.newPage({
    viewport: { width, height: sizes[width] },
    hasTouch: width <= 768,
    reducedMotion: motion ? 'no-preference' : 'reduce',
    colorScheme: dark ? 'dark' : 'light',
    serviceWorkers: 'block',
  });
  const root = web ? reference : expo;
  const domain = 'http://127.0.0.1:8833';
  let role = 'OWNER',
    fixture;
  let resume;
  // A held response makes a real pending query visible until the next capture.
  function release() {
    resume?.();
    resume = undefined;
  }
  page.on('close', release);
  const errors = [],
    requests = [];
  page.setDefaultTimeout(5500);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('requestfailed', (r) => {
    if (r.resourceType() === 'script' && r.failure()?.errorText !== 'net::ERR_ABORTED')
      errors.push(new URL(r.url()).pathname);
  });
  await page.routeWebSocket('**/*', (ws) => ws.close());
  await page.route('**/*', async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (url.pathname.startsWith('/test-fonts/') && fonts[path.basename(url.pathname)])
      return route.fulfill({ path: fonts[path.basename(url.pathname)] });
    if (url.origin === domain && !url.pathname.startsWith('/api/')) {
      const file = path.resolve(root, '.' + decodeURIComponent(url.pathname));
      if (file.startsWith(root + path.sep) && fs.statSync(file, { throwIfNoEntry: false })?.isFile())
        return route.fulfill({ path: file });
      if (request.resourceType() === 'document') return route.fulfill({ path: root + '/index.html' });
    }
    if (url.hostname.includes('google'))
      return route.fulfill({
        body: Object.keys(fonts)
          .map(
            (k) =>
              "@font-face{font-family:'Plus Jakarta Sans';font-weight:" +
              parseInt(k) +
              ';src:url(' +
              domain +
              '/test-fonts/' +
              k +
              ')}',
          )
          .join(''),
        contentType: 'text/css',
      });
    const p = url.pathname.replace(/^.*\/api\//, '/');
    const headers = {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': '*',
      'access-control-allow-methods': '*',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ headers });
    requests.push([request.method(), p, url.search]);
    if (p === '/customers' && request.method() === 'GET' && fixture) {
      if (fixture === 'pending')
        await new Promise((resolve) => {
          resume = resolve;
        });
      else if (fixture === 'empty')
        return route.fulfill({
          headers,
          json: { data: [], pagination: { page: 1, total: 0, totalPages: 1 } },
        });
      else if (fixture === 'error')
        return route.fulfill({ headers, status: 400, json: { error: 'Unable to load customers' } });
    }
    if (request.method() !== 'GET' && p === '/sales')
      return route.fulfill({ headers, json: { data: { id: 'receipt' } } });
    return route.fulfill({
      json:
        p === '/auth/me'
          ? { user: { ...user, role } }
          : responses[p] || { data: [], pagination: { total: 0, totalPages: 1 } },
      headers,
    });
  });
  await page.addInitScript(
    ({ user, session, pub, dark, web }) => {
      window.print = () => {};
      localStorage.setItem('theme', dark ? 'dark' : 'light');
      localStorage.setItem(
        'nexsyrus_ui_preferences_v1',
        JSON.stringify({ isDark: dark, glassMode: 'adaptive' }),
      );
      if (pub.includes(location.pathname)) {
        for (const key of [
          'supabase_session_json',
          'auth_profile_json',
          'sb-example-auth-token',
          'med_pos_session_v2',
          'med_pos_user',
        ])
          localStorage.removeItem(key);
        sessionStorage.clear();
        return;
      }
      user.role = !web || location.pathname.startsWith('/admin') ? 'SUPER_ADMIN' : 'OWNER';
      if (!web && !location.pathname.startsWith('/admin'))
        sessionStorage.setItem('medpos-view', JSON.stringify({ id: 'test', name: 'Test Pharmacy' }));
      localStorage.setItem('supabase_session_json', JSON.stringify(session));
      localStorage.setItem('auth_profile_json', JSON.stringify(user));
      localStorage.setItem('sb-example-auth-token', JSON.stringify(session));
      localStorage.setItem(
        'med_pos_session_v2',
        JSON.stringify({ accessToken: 'fixture', refreshToken: 'fake' }),
      );
      localStorage.setItem('med_pos_user', JSON.stringify({ ...user, clinicId: 'test' }));
    },
    { user, session, pub, dark, web },
  );
  async function visit(p, state) {
    release();
    fixture = state?.fixture;
    errors.length = requests.length = 0;
    role = !web || p.startsWith('/admin') ? 'SUPER_ADMIN' : 'OWNER';
    await page.goto(domain + p, { waitUntil: 'load', timeout: 15000 });
    await page
      .waitForFunction(() => document.body.innerText.trim().length > 12, null, { timeout: 2500 })
      .catch(() => {});
    await page.waitForTimeout(340);
    await page.evaluate(() => document.fonts.ready.then(() => true));
    if (state?.open) {
      const before = await page.locator('body').innerText();
      await state.open(page, web);
      await page.waitForFunction((text) => document.body.innerText !== text, before);
      await page.waitForTimeout(360);
    }
    if (fixture === 'error')
      await page
        .getByText(/retry|try again|unable to load|failed to load/i)
        .first()
        .waitFor({ timeout: 12000 });
    return await page.evaluate(() => {
      const all = [
        ...document.querySelectorAll(
          'a,button,[role="button"],[role="link"],[role="radio"],input,select,textarea',
        ),
      ].filter((n) => n.getBoundingClientRect().width);
      const labels = all
        .map((n) =>
          (n.getAttribute('aria-label') || n.innerText || n.placeholder || n.title || '')
            .replace(/\s+/g, ' ')
            .trim(),
        )
        .filter(Boolean);
      return {
        route: location.pathname,
        total: all.length,
        labels,
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
        content: document.body.innerText.replace(/\s+/g, ' ').trim(),
        motion: document.getAnimations().length,
      };
    });
  }
  return { page, visit, errors, requests };
}

async function capture(page) {
  // Capture the scrolling workspace separately from fixed header and dock.
  const pane = await page.evaluateHandle(
    () =>
      [document.scrollingElement, ...document.querySelectorAll('main,div,section')]
        .filter(
          (n) =>
            n &&
            n.clientWidth >= innerWidth * 0.45 &&
            n.clientHeight > innerHeight * 0.32 &&
            n.scrollHeight > n.clientHeight + 2 &&
            (n === document.scrollingElement || /(auto|scroll)/.test(getComputedStyle(n).overflowY)),
        )
        .sort((a, b) => b.clientWidth - a.clientWidth)[0] || document.scrollingElement,
  );
  try {
    const { top, bottom, extra } = await pane.evaluate((n) => {
      n.scrollTop = 0;
      const r = n.getBoundingClientRect();
      return {
        top: Math.max(0, Math.ceil(r.top)),
        bottom: Math.min(innerHeight, Math.floor(r.bottom)),
        extra: n.scrollHeight - n.clientHeight,
      };
    });
    const first = await page.screenshot();
    if (!extra || bottom <= top) return first;
    const initial = PNG.sync.read(first),
      { width, height } = initial,
      out = new PNG({ width, height: height + extra });
    PNG.bitblt(initial, out, 0, 0, width, bottom, 0, 0);
    if (bottom < height) PNG.bitblt(initial, out, 0, bottom, width, height - bottom, 0, bottom + extra);
    for (let y = 0; y < extra;) {
      const next = await pane.evaluate(
        async (n, pos) => {
          n.scrollTop = pos;
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
          return n.scrollTop;
        },
        Math.min(extra, y + bottom - top),
      );
      if (next <= y) throw Error('Workspace did not scroll');
      const rows = next - y;
      const shot = PNG.sync.read(await page.screenshot());
      PNG.bitblt(shot, out, 0, bottom - rows, width, rows, 0, bottom + y);
      y = next;
    }
    await pane.evaluate((n) => {
      n.scrollTop = 0;
    });
    return PNG.sync.write(out, { deflateLevel: 2 });
  } finally {
    await pane.dispose();
  }
}
module.exports = { pageFor, capture, sizes, paths, output, reference, expo, chromium };
