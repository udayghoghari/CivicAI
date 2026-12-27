const { chromium } = require('playwright-core');
const mongoose = require('mongoose'),
  crypto = require('crypto'),
  { execFileSync } = require('child_process');
const db = 'civicai_layout_' + crypto.randomBytes(16).toString('hex'),
  uri = 'mongodb://127.0.0.1:27017/' + db;
process.env.MONGODB_URI = uri;
process.env.CIVICAI_DEMO_PASSWORD = crypto.randomBytes(24).toString('hex');
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
const app = require('../server/src/index');
const path = require('node:path');
const shots = require('node:fs').mkdtempSync(path.join(require('node:os').tmpdir(), 'civicai-screens-'));
console.log('Demo screenshots', shots);
let browser,
  server,
  checks = 0,
  errors = 0;
(async () => {
  await mongoose.connect(uri);
  execFileSync(process.execPath, [path.resolve(__dirname, '../server/src/seed.js')], {
    windowsHide: true,
    env: process.env,
  });
  await require('../server/src/models/Complaint').updateMany({}, { point: { lat: 19.03, lng: 73.07 } });
  server = app.listen(0, '127.0.0.1');
  await require('events').once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  browser = await chromium.launch({ channel: 'msedge', headless: true });
  for (const role of ['citizen', 'admin', 'staff']) {
    const page = await browser.newPage({
      viewport: { width: 360, height: 800 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(4500);
    page.on('pageerror', (e) => {
      errors++;
      console.log('JS', e.message);
    });
    await page.route('**/*', (r) => (r.request().url().startsWith(base) ? r.continue() : r.abort()));
    const click = (s) => page.locator(s).first().click();
    async function check(name) {
      for (const width of [320, 360, 390, 667, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: width === 667 ? 375 : width <= 390 ? 740 : 900 });
        await page.waitForTimeout(50);
        checks++;
        const bad = await page.evaluate(() => {
          const els = [
            ...document.querySelectorAll(
              'button,input,select,textarea,.desk-top,.desk-page,.detail-modal,.detail-content,.desk-popup,.form-card,.table-card,.overview-strip,.desk-title,.metric,.desk-card,.issue-text,.form-actions',
            ),
          ];
          const out = new Set();
          if (document.documentElement.scrollWidth > innerWidth + 2) out.add('page');
          for (const e of els) {
            const b = e.getBoundingClientRect();
            if (!b.width || !b.height || e.closest('.leaflet-container')) continue;
            if (
              b.right > innerWidth + 2 ||
              b.left < -2 ||
              (e.scrollWidth > e.clientWidth + 3 && !e.matches('input,select,textarea'))
            )
              out.add(e.className || e.tagName);
          }
          return [...out];
        });
        if (bad.length) {
          errors++;
          console.log(role, name, width, bad.join(','));
        }
        if (width === 320 && (role === 'citizen' || name === 'repair'))
          await page.screenshot({ path: path.join(shots, role + '-' + name + '.png') });
      }
      await page.setViewportSize({ width: 360, height: 740 });
    }
    await page.goto(base);
    await page.waitForSelector('.demo-actions');
    if (role === 'citizen') await check('login');
    await page.selectOption('.demo-actions select', role);
    page.once('dialog', dialog => dialog.accept(process.env.CIVICAI_DEMO_PASSWORD));
    await click('.demo-actions button');
    await page.waitForSelector('.recent-entry');
    await check('home');
    if (role === 'citizen') {
      await click('.desk-tools .desk-control');
      await page.waitForSelector('.desk-updates button');
      await check('alerts');
      await page.keyboard.press('Escape');
      await click('.desk-top > button');
      await page.waitForSelector('.desk-drawer[open]');
      await click('.desk-drawer nav button:nth-of-type(3)');
      await page.waitForSelector('.report-form');
      await check('form');
      await page.selectOption('select[name="city"]', 'Navi Mumbai');
      await page.selectOption('select[name="area"]', 'Kharghar');
      await page.selectOption('select[name="sector"]', 'Sector 20');
      await page.locator('.form-actions button').scrollIntoViewIfNeeded();
      await check('upload');
      await page.evaluate(() => scrollTo(0, 0));
      await page.selectOption('.language-picker select', 'mr');
      await check('marathi');
      await page.selectOption('.language-picker select', 'hi');
      await check('hindi');
      await page.selectOption('.language-picker select', 'en');
    }
    if (role === 'citizen') {
      const Model = require('../server/src/models/Complaint');
      await Model.findOneAndUpdate(
        { category: 'Waste' },
        {
          shareTitle: true,
          title:
            'Overflowing bins outside the main entrance of the bus station near the pedestrian crossing in Kharghar',
        },
      );
    }
    await page.goto(base + '/complaints');
    await page.waitForSelector('.table-row');
    await check('list');
    await click('.table-row');
    await page.waitForSelector('.detail-modal');
    await check('detail');
    if (role === 'staff') {
      await page.selectOption('.edit-controls select', 'Resolved');
      await page
        .locator('.edit-controls input[type=file]')
        .setInputFiles(path.join(shots, 'citizen-home.png'));
      await page.locator('.save-update').scrollIntoViewIfNeeded();
      await check('repair');
    }
    await click('.modal-close');
    if (role === 'citizen') {
      await page.goto(base + '/community');
      await page.waitForSelector('.shared-list');
      await check('community');
    }
    await page.goto(base + '/profile');
    await page.waitForSelector('.profile-editor');
    await check('profile');
    await page.goto(base + '/map');
    await page.waitForSelector('.leaflet-container');
    await check('map');
    await click('.map-card .filter-tabs button:last-child');
    await check('heatmap');
    await page.setViewportSize({ width: 667, height: 375 });
    await click('.desk-top > button');
    await page.locator('.desk-drawer nav button').last().scrollIntoViewIfNeeded();
    await page.keyboard.press('Escape');
    await click('.desk-account');
    await click('.desk-popup button:last-child');
    await page.waitForSelector('.demo-actions');
    await page.close();
  }
})()
  .catch((e) => {
    console.error(e.stack);
    process.exitCode = 1;
  })
  .finally(async () => {
    console.log({ checks, errors });
    if (errors) process.exitCode = 1;
    await browser?.close();
    server?.close();
    if (mongoose.connection.name === db && /^civicai_layout_[a-f0-9]{32}$/.test(db))
      await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
