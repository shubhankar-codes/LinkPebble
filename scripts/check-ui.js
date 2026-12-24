// Only run against a fresh, disposable local database. The application must be running.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const base = process.env.BASE_URL;
if (process.env.DISPOSABLE_UI_TEST !== 'yes' || !/^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(base))
  throw new Error('Set a loopback BASE_URL and DISPOSABLE_UI_TEST=yes on a disposable instance.');
const width = Number(process.env.WIDTH || 1440);
const password = 'ui-' + Date.now();
const email = 'review-' + width + '@example.org';
const home = 'https://github.com/shubhankar-codes/LinkPebble';
const slug = 'project-' + width;
async function check(browser) {
  const context = await browser.newContext({
    viewport: { width, height: width === 390 ? 844 : 900 },
    hasTouch: width <= 820,
    permissions: ['clipboard-read', 'clipboard-write'],
    reducedMotion: 'reduce',
    colorScheme: 'light',
  });
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error' && m.text().includes('Content Security Policy')) errors.push(m.text());
  });
  p.setDefaultTimeout(5000);
  const el = (q) => p.locator(q).first();
  const click = (q) => el(q).click();
  const fill = (q, v) => el(q).fill(v);
  const visible = (q) => el(q).waitFor();
  const select = (q, v) => el(q).selectOption(v);
  const submit = () => click('dialog [type=submit]');
  const escape = () => p.keyboard.press('Escape');
  const capture = async (name) => {
    await p.evaluate(() => document.fonts.ready);
    assert.ok(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <= innerWidth &&
          [...document.querySelectorAll('dialog[open]')].every(
            (d) => d.scrollWidth <= d.clientWidth + 1,
          ),
      ),
      name + ' overflow',
    );
    if (process.env.SCREENSHOTS)
      await p.screenshot({
        path: process.env.SCREENSHOTS + '/' + name + '-' + width + '.png',
        fullPage: true,
        animations: 'disabled',
      });
  };
  const popup = async (q) => {
    const [tab] = await Promise.all([context.waitForEvent('page'), click(q)]);
    await tab.waitForLoadState();
    return tab;
  };
  const copy = async (q) => {
    await click(q);
    await visible('#toast:text("Link copied")');
    assert.ok((await p.evaluate(() => navigator.clipboard.readText())).includes(base));
  };
  await p.goto(base, { waitUntil: 'networkidle' });
  await capture('after');
  await p.keyboard.press('Tab');
  await p.keyboard.press('Enter');
  assert.ok(await el('#main').evaluate((n) => n === document.activeElement));
  await click('#health');
  await click('#theme');
  await p.reload({ waitUntil: 'networkidle' });
  assert.equal(await el('html').getAttribute('data-theme'), 'dark');
  await capture('dark');
  await click('#theme');
  await click('nav a[href="#analytics"]');
  await click('#insights [data-auth]');
  await escape();
  await click('nav a[href="#bio"]');
  await visible('#pages [data-auth]');
  await click('.brand');
  await fill('#url', 'ftp://example.org');
  await click('#quick [type=submit]');
  await visible('#quick [role=alert]');
  await fill('#url', home);
  await click('#quick [type=submit]');
  await copy('dialog [data-copy]');
  await click('dialog [data-close]');
  await click('#session [data-auth="login"]');
  await click('dialog [data-auth]');
  await fill('[name=email]', email);
  await fill('[name=password]', password);
  await submit();
  await visible('#logout');
  await click('nav a[href="#analytics"]');
  await click('#insights a[href="#links"]');
  await click('[data-start]');
  await fill('#url', home + '?utm_source=portfolio');
  await click('#custom');
  await fill('[name=custom_slug]', slug);
  await fill('[name=max_clicks]', '12');
  await click('summary:text("Redirect")');
  await click('#add-rule');
  await select('#rules select', 'country');
  await fill('#rules span input', 'in');
  await fill('#rules [name=destination]', home);
  await click('#add-rule');
  await click('#rules .editor-row:last-child button');
  await click('summary:text("Social")');
  await fill('[name=og_title]', 'LinkPebble on GitHub');
  await fill('[name=og_description]', 'Project repository');
  await capture('customize');
  await submit();
  await visible('dialog [data-copy]');
  await escape();
  await copy('.link-row [data-copy]');
  await select('#filter', 'active');
  await visible('[data-edit]');
  await select('#filter', 'all');
  await click('[data-stats]');
  await click('#report [data-copy]');
  await click('nav a[href="#links"]');
  await click('[data-qr]');
  await p.waitForFunction(() => document.querySelector('.qr')?.naturalWidth === 512);
  const [download] = await Promise.all([p.waitForEvent('download'), click('a[download]')]);
  assert.equal(download.suggestedFilename(), slug + '.png');
  await escape();
  const preview = await popup('a[aria-label^="Preview"]');
  assert.equal(await preview.locator('h1').innerText(), 'LinkPebble on GitHub');
  await preview.close();
  await click('[data-edit]');
  await fill('[name=password]', 'test-pass');
  await submit();
  await visible('.tile use[href$="#lock-keyhole"]');
  await select('#filter', 'protected');
  await visible('[data-edit]');
  const gate = await popup('.name a');
  await gate.fill('input', 'wrong');
  await gate.click('button');
  await gate.waitForSelector('[role=alert]');
  await gate.fill('input', 'test-pass');
  await gate.click('button');
  await gate.waitForSelector('a.button');
  await gate.close();
  await click('[data-edit]');
  await click('[name=remove]');
  await click('summary:text("Redirect")');
  await click('#rules button');
  await submit();
  await visible('[data-clear]');
  await click('[data-clear]');
  for (let i = 0; i < 3; i++)
    assert.equal((await context.request.get(base + '/' + slug, { maxRedirects: 0 })).status(), 302);
  await el('#theme').focus();
  await p.keyboard.press('Tab');
  await p.keyboard.press('/');
  assert.ok(await el('#search').evaluate((n) => n === document.activeElement));
  await fill('#search', 'nomatch');
  await click('[data-clear]');
  await click('[data-stats]');
  await visible('.chart-head strong:text-is("3")');
  await select('#period', '7');
  await visible('.plot button:nth-child(7)');
  await el('#toast').waitFor({ state: 'hidden' });
  await el('.plot button:last-child').focus();
  await capture('analytics');
  await el('.plot button').focus();
  await p.keyboard.press('ArrowRight');
  assert.ok(await el('.plot button:nth-child(2)').evaluate((b) => b === document.activeElement));
  await el('.plot button:last-child').hover();
  if (width <= 820) await el('.plot button:last-child').tap();
  await click('.switch button:last-child');
  await visible('.plot button:nth-child(24)');
  await click('.switch button:first-child');
  await click('.group summary');
  await select('#period', '90');
  await visible('.plot button:nth-child(90)');
  await click('.plot button:nth-child(65)');
  await select('#period', 'custom');
  await fill('.dates input', '2020-01-01');
  await click('.dates button');
  await visible('#report [data-retry]');
  await fill('.dates input', new Date().toISOString().slice(0, 10));
  await click('.dates button');
  await visible('.chart');
  await click('#reload');
  await visible('.chart');
  await click('nav a[href="#links"]');
  for (let i = 0; i < 6; i++) {
    await fill('#url', home + '/tree/main?ref=' + i);
    await click('#quick [type=submit]');
    await visible('dialog [data-copy]');
    await escape();
  }
  await click('[data-next]');
  await click('[data-prev]');
  await select('#sort', 'old');
  await select('#sort', 'az');
  await select('#sort', 'new');
  await select('#filter', 'expired');
  await click('[data-clear]');
  await click('#refresh-links');
  await visible('[data-edit]');
  await p.reload({ waitUntil: 'networkidle' });
  await select('#sort', 'clicks');
  await visible('[data-stats]:text("3 clicks")');
  await capture('links');
  await click('nav a[href="#analytics"]');
  await select('#tracked', slug);
  await visible('.chart-head strong:text-is("3")');
  await click('nav a[href="#bio"]');
  await click('#new-page');
  await fill('[name=username]', slug);
  await fill('[name=title]', 'LinkPebble');
  await fill('[name=bio]', 'Small links. Clear insights.');
  await fill('[name=label]', 'Repository');
  await fill('[name=url]', home);
  await click('#add-bio');
  await click('#bio-links .editor-row:last-child button');
  await submit();
  await copy('.bio-item [data-copy]');
  await click('[data-page]');
  await fill('[name=title]', 'Project');
  await submit();
  await visible('.bio-item h3:text("Project")');
  const bio = await popup('.bio-item a');
  assert.equal(await bio.locator('.bio-links a').getAttribute('href'), home);
  await bio.close();
  await click('nav a[href="#links"]');
  await click('[data-edit]');
  await fill('[name=url]', home);
  await fill('[name=expires_at]', '2099-10-10T15:00');
  await submit();
  await visible('#toast:text("Changes saved")');
  await click('[data-delete]');
  await click('dialog button:text("Cancel")');
  await click('[data-delete]');
  await submit();
  await visible('#toast:text("Link deleted")');
  await click('#logout');
  await click('#session [data-auth=login]');
  await fill('[name=email]', email);
  await fill('[name=password]', password);
  await submit();
  await visible('[data-edit]');
  assert.equal(await p.locator('.link-row').count(), 6);
  await p.route('**/api/links', (route) => route.abort(), { times: 1 });
  await click('#refresh-links');
  await click('#collection [data-retry]');
  await visible('[data-edit]');
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await p.route(
    '**/api/links',
    async (route) => {
      const response = await route.fetch();
      await pending;
      await route.fulfill({ response });
    },
    { times: 1 },
  );
  await click('#refresh-links');
  await visible('.skeleton');
  await click('#logout');
  const response = p.waitForResponse((r) => r.url() === base + '/api/links');
  release();
  await response;
  await visible('#collection [data-auth]');
  assert.equal(await p.locator('.link-row').count(), 0);
  await click('#session [data-auth=login]');
  await fill('[name=email]', email);
  await fill('[name=password]', password);
  await submit();
  await visible('[data-edit]');
  await p.evaluate(() => sessionStorage.setItem('lf-token', 'expired'));
  await p.reload();
  await visible('#toast:text("Session expired")');
  assert.equal(await p.locator('.link-row').count(), 0);
  await p.evaluate(() => sessionStorage.setItem('lf-user', '{'));
  await p.reload();
  await visible('#session [data-auth]');
  assert.deepEqual(errors, []);
  console.log('PASS browser interactions at ' + width + 'px');
}
async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser);
  } finally {
    await browser.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
