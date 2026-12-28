const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const mongoose = require('mongoose'),
  crypto = require('crypto'),
  { execFileSync } = require('child_process');
const db = 'civicai_layout_' + crypto.randomBytes(16).toString('hex'),
  uri = 'mongodb://127.0.0.1:27017/' + db;
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
for (const key of ['ADMIN','MAYA','ROADS','WASTE','WATER']) process.env['DEMO_' + key + '_PASSWORD'] = require('node:crypto').randomBytes(18).toString('hex');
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
        if (width === 1440 && name === 'home' && role === 'citizen')
          await page.screenshot({ path: path.join(shots, 'desktop-home.png') });
        if (width === 320 && (role === 'citizen' || name === 'repair'))
          await page.screenshot({ path: path.join(shots, role + '-' + name + '.png') });
      }
      await page.setViewportSize({ width: 360, height: 740 });
    }
    await page.goto(base);
    await page.waitForSelector('.demo-actions');
    if (role === 'citizen') {
      await check('login');
      await click('.auth-switch button');
      await page.selectOption('select[name="city"]', 'Navi Mumbai');
      await page.selectOption('select[name="area"]', 'Kharghar');
      assert.equal(await page.locator('select[name="sector"]').getAttribute('required'), '');
      await page.selectOption('select[name="sector"]', 'Sector 46');
      await page.selectOption('select[name="city"]', 'Pune');
      assert.equal(await page.inputValue('select[name="area"]'), '');
      assert.equal(await page.inputValue('select[name="sector"]'), '');
      await page.selectOption('select[name="area"]', '__custom__');
      await page.fill('input[name="customArea"]', 'Test locality');
      await check('registration');
      await click('.auth-switch button');
    }
    await page.selectOption('.demo-actions select', role);
    const account = { admin: 'ADMIN', citizen: 'MAYA', staff: 'ROADS' }[role];
    await page.locator('input[type=password]').fill(process.env['DEMO_' + account + '_PASSWORD']);
    await click('.demo-actions button');
    await page.waitForSelector('.recent-entry');
    await check('home');
    const closeDetails = () => page.waitForSelector('.detail-modal', { state: 'hidden' });
    await click('.recent-entry');
    await page.waitForSelector('dialog[open] .detail-modal');
    await page.keyboard.press('Escape');
    await closeDetails();
    assert.equal(page.url(), base + '/');
    await page.selectOption('.activity select', '7');
    assert.equal(await page.locator('.chart-key b').first().textContent(), role === 'staff' ? '1' : '3');
    await page.locator('.plot-scrub').focus();
    await page.keyboard.press('ArrowLeft');
    await page.waitForSelector('.chart-tip');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.chart-tip', { state: 'hidden' });
    await click('.metric-pending');
    await page.waitForURL('**/complaints?status=Pending');
    await page.waitForSelector('.mobile-dock .dock-complaints[aria-current]');
    if (role === 'citizen') {
      await click('.table-row');
      await page.waitForSelector('.detail-modal');
      await page.goBack();
      await closeDetails();
      assert.equal(new URL(page.url()).searchParams.get('status'), 'Pending');
      assert.equal(await page.locator('.filter-tabs .selected').textContent(), 'Pending');
    }
    await click('.mobile-dock .dock-dashboard');
    await page.waitForSelector('.recent-entry');
    await click('.recent-entry');
    await page.waitForSelector('.detail-modal');
    await page.goBack();
    await closeDetails();
    assert.equal(page.url(), base + '/');
    await page.goForward();
    await page.waitForSelector('.detail-modal');
    await click('.modal-close');
    await closeDetails();
    if (role === 'citizen') {
      await click('.mobile-search');
      await page.waitForSelector('.desk-search input:focus');
      await page.fill('.desk-search input', 'Pothole');
      await page.keyboard.press('Enter');
      await page.waitForSelector('.table-row');
      assert.equal(await page.locator('.table-row').count(), 1);
      await page.goBack();
      await page.waitForSelector('.recent-entry');
      await page.selectOption('.language-picker select', 'hi');
      await check('home-hindi');
      await page.selectOption('.language-picker select', 'mr');
      await check('home-marathi');
      await page.selectOption('.language-picker select', 'en');
      await click('.desk-tools .desk-control');
      await page.waitForSelector('.desk-updates button');
      await check('alerts');
      await page.keyboard.press('Escape');
      await click('.desk-top > button');
      await page.waitForSelector('.desk-drawer[open]');
      await click('.desk-drawer nav button:nth-of-type(3)');
      await page.waitForSelector('.report-form');
      await check('form');
      const step = n => page.waitForSelector('.report-form[data-step="' + n + '"]');
      const advance = () => click('.form-actions button[type=submit]');
      const file = page.locator('.report-form input[type=file]');
      const screenshot = path.join(shots, 'citizen-home.png');
      const choices = await page.locator('select[name="category"] option').evaluateAll(
        options => options.map(option => option.value)
      );
      assert.deepEqual(choices, ['', 'AI', ...Object.keys(require('../shared/departments.json'))]);
      // Stub predictions and submit responses. The workflow suite tests real database writes.
      const prediction = {
        category: 'Roads', confidence: 0.9,
        textReview: { state: 'issue', trainedCategory: 'Roads', trainedScore: 0.9,
          priority: 'Medium', impact: 'disruption' },
      };
      const imageCategory = { model: 'qwen3-vl:8b-instruct', category: 'Roads', evidence: 'clear',
        confidence: null, scene: 'A pothole in the road.' };
      const clear = { status: 'no_strong_ai_signal', aiGeneratedScore: 0.12 };
      let analysis = { imageCategory: { ...imageCategory, category: 'Unrelated photo',
        subject: 'personal_or_indoor', scene: '' }, imageVerification: { status: 'not_checked' } };
      await page.route('**/api/complaints/suggest-category', r => r.fulfill({ json: prediction }));
      await page.route('**/api/complaints/verify-image', r => r.fulfill({ json: analysis }));
      const submissions = [];
      await page.route('**/api/complaints', r => {
        if (r.request().method() !== 'POST') return r.continue();
        submissions.push(r.request().postDataBuffer().toString('latin1'));
        if (submissions.length <= 2) return r.fulfill({ status: 409, json: {
          code: 'REVIEW_CHOICE_REQUIRED', reasons: ['Check photo'], prediction, imageCategory,
        } });
        if (submissions.length === 3) return r.fulfill({ status: 409, json: {
          code: 'POSSIBLE_DUPLICATE', report: { id: 'example', title: 'Test issue', area: 'Kharghar',
            status: 'Pending', reasons: ['Similar photo'] },
        } });
        return r.fulfill({ status: 201, json: { complaint: { manualReviewRequired: true } } });
      });
      await advance();
      await step(1);
      await file.setInputFiles({ name: 'wrong.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
      await page.waitForSelector('.report-form [role=alert]');
      await file.setInputFiles(screenshot);
      await click('.remove-photo');
      await page.waitForSelector('.upload-area img', { state: 'detached' });
      await page.fill('input[name=title]', 'Pothole');
      await page.selectOption('select[name=category]', 'Waste');
      await page.fill('textarea[name=description]', 'Road damage');
      await advance();
      await page.waitForSelector('.report-form [role=alert]');
      await step(1);
      await page.fill('textarea[name=description]', '');
      await file.setInputFiles(screenshot);
      await page.waitForSelector('.upload-area img');
      await check('preview');
      await page.selectOption('.language-picker select', 'hi');
      await check('details-hindi');
      await page.selectOption('.language-picker select', 'mr');
      await check('details-marathi');
      await page.selectOption('.language-picker select', 'en');
      await click('.ai-review-button');
      await page.getByText('No civic issue detected', { exact: true }).waitFor();
      await page.getByText('Personal item or indoor scene', { exact: true }).waitFor();
      assert.equal(await page.locator('.origin-finding .analysis-score').count(), 0);
      await page.locator('.analysis').scrollIntoViewIfNeeded();
      await check('unrelated');
      analysis = { imageCategory: { category: 'Waste', confidence: 0.65, fallback: true },
        imageVerification: { status: 'suspected_ai', aiGeneratedScore: 0.81 } };
      await click('.ai-review-button');
      await page.getByText('Possible AI-generated image', { exact: true }).waitFor();
      assert.ok((await page.innerText('.analysis')).includes('MobileCLIP'));
      assert.equal(await page.locator('.analysis[data-tone="match"]').count(), 0);
      analysis = { draft: 'There is a pothole.', imageCategory, imageVerification: clear };
      await click('.ai-review-button');
      await page.getByText('Category mismatch', { exact: true }).waitFor();
      assert.equal(await page.locator('.analysis-row').first().locator('.analysis-score').count(), 0);
      assert.ok((await page.innerText('.origin-finding')).includes('12%'));
      await page.selectOption('select[name=category]', 'Roads');
      await page.getByText('Categories agree', { exact: true }).waitFor();
      await page.locator('.analysis').scrollIntoViewIfNeeded();
      await check('matched');
      await click('.description-check button');
      assert.equal(await page.locator('.analysis:focus').count(), 1);
      prediction.textReview.disagreement = true;
      prediction.textReview.trainedCategory = 'Waste';
      await page.fill('input[name=title]', 'Pothole near school');
      await page.getByText('Text models suggest different categories', { exact: true }).waitFor();
      const classifier = await page.innerText('.analysis .analysis-row:nth-of-type(2) .analysis-score');
      assert.ok(classifier.includes('Waste') && classifier.includes('90%'));
      assert.equal(await page.locator('.analysis[data-tone="match"]').count(), 0);
      prediction.textReview.disagreement = false;
      prediction.textReview.trainedCategory = 'Roads';
      await page.fill('input[name=title]', 'Pothole');
      await page.getByText('Categories agree', { exact: true }).waitFor();
      await page.selectOption('select[name=category]', 'Waste');
      await click('.photo-draft .outline-button');
      assert.equal(await page.inputValue('textarea[name=description]'), 'There is a pothole.');
      const description = 'There is a pothole beside the school.';
      await page.fill('textarea[name=description]', description);
      await advance();
      await step(2);
      await page.selectOption('select[name="city"]', 'Navi Mumbai');
      await page.selectOption('select[name="area"]', 'Kharghar');
      await advance();
      assert.equal(await page.locator('select[name=sector]:invalid').count(), 1);
      await page.selectOption('select[name="sector"]', 'Sector 20');
      await page.fill('input[name=address]', 'School gate');
      await page.check('.share-choice input');
      await check('location');
      await page.goBack();
      await step(1);
      assert.equal(await page.inputValue('textarea[name=description]'), description);
      await page.goForward();
      await step(2);
      assert.equal(await page.inputValue('select[name=sector]'), 'Sector 20');
      await advance();
      await step(3);
      await check('review');
      assert.equal(submissions.length, 0);
      assert.ok((await page.innerText('.report-summary')).includes(description));
      await click('.report-summary section:last-of-type button');
      await step(2);
      assert.ok(await page.isChecked('.share-choice input'));
      await page.fill('input[name=address]', 'East gate');
      await advance();
      await step(3);
      assert.ok((await page.innerText('.report-summary')).includes('East gate'));
      await page.selectOption('.language-picker select', 'mr');
      await check('marathi');
      await page.selectOption('.language-picker select', 'hi');
      await check('hindi');
      await page.selectOption('.language-picker select', 'en');
      await advance();
      await page.waitForSelector('#choice-title');
      assert.equal(submissions.length, 1);
      assert.ok(!submissions[0].includes('requestManualReview'));
      await click('.review-choice .category-options button');
      await step(1);
      assert.equal(await page.inputValue('select[name=category]'), 'Roads');
      assert.equal(await page.inputValue('textarea[name=description]'), description);
      await advance();
      await step(2);
      assert.equal(await page.inputValue('input[name=address]'), 'East gate');
      await advance();
      await step(3);
      assert.equal(submissions.length, 1);
      await advance();
      await page.waitForSelector('#choice-title');
      assert.ok(!submissions[1].includes('requestManualReview'));
      await click('.review-choice .primary-button');
      await page.waitForSelector('#duplicate-title');
      assert.ok(submissions[2].includes('requestManualReview'));
      await click('.review-choice button:last-of-type');
      await page.waitForURL('**/complaints');
      assert.equal(submissions.length, 4);
      for (const field of ['requestManualReview', 'separateFrom', 'East gate', description, 'Sector 20']) {
        assert.ok(submissions[3].includes(field), field);
      }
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
      await page.route('**/api/complaints/*', r => r.request().method() === 'PATCH'
        ? r.fulfill({ status: 409, json: { code: 'REPAIR_CHECK_REQUIRED', result: 'different_site',
          message: 'Check the repair photo and explain what you verified.' } })
        : r.continue());
      await click('.save-update');
      await page.getByText('Location mismatch', { exact: true }).waitFor();
      assert.ok(await page.isDisabled('.save-update'));
      await page.fill('.edit-controls textarea', 'Checked the street address.');
      assert.ok(await page.isEnabled('.save-update'));
      await check('repair-warning');
      assert.ok(await page.isVisible('.repair-finding'));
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
