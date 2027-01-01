const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const mongoose = require('mongoose'),
  crypto = require('crypto'),
  { execFileSync } = require('child_process');
const db = 'civicai_layout_' + crypto.randomBytes(16).toString('hex'),
  uri = 'mongodb://127.0.0.1:27017/' + db;
process.env.MONGODB_URI = uri;
process.env.JWT_SECRET = crypto.randomBytes(32).toString('hex');
for (const key of ['ADMIN','MAYA','ROADS','WASTE','WATER','DRAINAGE','STREETLIGHTS']) process.env['DEMO_' + key + '_PASSWORD'] = require('node:crypto').randomBytes(18).toString('hex');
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
  const Complaint = require('../server/src/models/Complaint');
  const now = Date.now();
  await Complaint.updateOne({ category: 'Roads' }, {
    dueAt: new Date(now - 1000),
    updates: Array.from({ length: 6 }, (_, i) => ({
      message: i ? 'Repair update ' + i : 'Report submitted and added to the department review queue.',
      createdAt: new Date(now - (7 - i) * 60000),
    })),
  });
  await Complaint.updateOne({ category: 'Waste' }, { dueAt: new Date(now + 3600000) });
  assert.equal(await require('../server/src/services/escalation').escalateOverdue(), 1);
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
        if (width === 320 && (role === 'citizen' || name === 'repair' || name === 'home'))
          await page.screenshot({ path: path.join(shots, role + '-' + name + '.png') });
      }
      await page.setViewportSize({ width: 360, height: 740 });
    }
    await page.goto(base);
    await page.waitForSelector('.demo-actions');
    if (role === 'citizen') {
      await check('login');
      await click('.show-password');
      assert.equal(await page.getAttribute('#auth-password', 'type'), 'text');
      await click('.auth-switch button');
      assert.equal(await page.getAttribute('#auth-password', 'type'), 'password');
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
    const roleTitle = { citizen: 'Citizen', admin: 'Municipal Officer', staff: 'Department Officer' }[role];
    await page.selectOption('.demo-actions select', role);
    assert.equal(await page.locator('[name=demoRole] option:checked').textContent(), roleTitle);
    if (role === 'staff') {
      assert.equal(await page.locator('[name=demoDepartment] option').count(), 5);
      await page.selectOption('[name=demoDepartment]', 'Streetlights');
      await check('officer-sign-in');
      await page.selectOption('[name=demoDepartment]', 'Roads');
    }
    const account = { admin: 'ADMIN', citizen: 'MAYA', staff: 'ROADS' }[role];
    await page.locator('input[type=password]').fill(process.env['DEMO_' + account + '_PASSWORD']);
    await click('.demo-actions button');
    await page.waitForSelector('.recent-entry');
    assert.equal(await page.locator('.desk-account small').textContent(), roleTitle);
    await check('home');
    if (role !== 'citizen') {
      for (const language of ['hi', 'mr']) {
        await page.selectOption('.language-picker select', language);
        assert.equal(await page.locator('.desk-account small').textContent(),
          role === 'admin' ? 'नगरपालिका अधिकारी' : 'विभागीय अधिकारी');
        await check('home-' + language);
      }
      await page.selectOption('.language-picker select', 'en');
    }
    const focused = selector => page.waitForSelector(selector + ':focus');
    await page.locator('.skip-content').press('Enter');
    await focused('#workspace-content');
    assert.ok((await page.title()).includes('Overview'));
    for (const [button, destination] of [
      ['.desk-account', '.account-panel button'],
      ['.inbox-button', '.inbox-filters button'],
      ['.mobile-search', '.desk-search input'],
    ]) {
      await page.locator(button).press('Enter');
      await focused(destination);
      await page.keyboard.press('Escape');
      await focused(button);
    }
    await click('.desk-top > button');
    await page.waitForSelector('.desk-drawer[open]');
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForSelector('.desk-drawer[open]', { state: 'detached' });
    await page.setViewportSize({ width: 360, height: 740 });
    assert.ok(await page.locator('.mobile-dock button').evaluateAll(buttons =>
      buttons.length > 0 && buttons.every(b => b.offsetHeight >= 44 && b.offsetWidth >= 44)));
    assert.equal(await page.locator('.desk-page').evaluate(el => getComputedStyle(el).animationName), 'none');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await click('.desk-account');
    assert.equal(await page.locator('.account-panel').evaluate(el => getComputedStyle(el).animationName), 'panel-enter');
    await page.keyboard.press('Escape');
    const closeDetails = () => page.waitForSelector('.detail-modal', { state: 'hidden' });
    await click('.recent-entry');
    await page.waitForSelector('dialog[open] .detail-modal');
    assert.equal(await page.locator('.detail-modal').evaluate(el => getComputedStyle(el).animationName), 'mobile-sheet-enter');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('.detail-modal').evaluate(el => getComputedStyle(el).animationName), 'none');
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
    await focused('#workspace-content');
    assert.equal(await page.getAttribute('.filter-tabs .selected', 'aria-pressed'), 'true');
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
      await page.waitForSelector('.inbox-item.inbox-unread');
      await check('alerts');
      await click('.inbox-filters button:last-child');
      assert.equal(await page.locator('.inbox-item').count(), 1);
      await click('.inbox-head button');
      await page.waitForSelector('.inbox-item:not(.inbox-unread)');
      await click('.inbox-filters button:nth-child(2)');
      assert.ok(await page.locator('.inbox-unread').count() > 0);
      assert.equal(await page.locator('.inbox-item .escalation-label').count(), 0);
      await click('.inbox-filters button:last-child');
      await click('.inbox-item');
      await page.waitForSelector('.report-deadline.late');
      assert.equal(await page.locator('.report-deadline time').count(), 2);
      assert.equal(await page.locator('.timeline-entry').count(), 5);
      await page.waitForSelector('.timeline-entry:first-child .escalation-label');
      await click('.activity-log button');
      assert.equal(await page.locator('.timeline-entry').count(), 7);
      await page.selectOption('.activity-heading select', 'oldest');
      assert.match(await page.locator('.timeline-entry').first().innerText(), /Report submitted/);
      await page.waitForSelector('.timeline-entry:last-child .escalation-label');
      await check('escalation-history');
      await click('.modal-close');
      await closeDetails();
      await page.selectOption('.language-picker select', 'hi');
      await click('.inbox-button');
      await click('.inbox-filters button:last-child');
      await page.waitForSelector('.inbox-item:not(.inbox-unread)');
      assert.doesNotMatch(await page.innerText('.inbox-item'), /Deadline missed/);
      await check('alerts-hindi');
      await page.keyboard.press('Escape');
      await page.selectOption('.language-picker select', 'en');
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
            city: 'Navi Mumbai', category: 'Roads', sector: 'Sector 20', strong: true,
            status: 'Pending', count: 2, reasons: ['Similar photo', 'Nearby pin'] },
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
      analysis = { imageCategory: { ...imageCategory, subject: 'public_scene',
        category: 'Unclear photo', evidence: 'uncertain', scene: 'A roadside pole.',
        secondaryCategory: 'Streetlights' }, imageVerification: clear };
      await click('.ai-review-button');
      await page.getByText(/Possible category for review/).waitFor();
      assert.equal(await page.locator('.analysis[data-tone="match"]').count(), 0);
      assert.equal(await page.inputValue('select[name=category]'), 'Waste');
      await check('second-opinion');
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
      assert.equal(await page.locator('.report-form input[type=checkbox]').count(), 0);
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
      assert.match(await page.innerText('.report-summary'), /Name visible to Department Officers/);
      assert.match(await page.innerText('.report-summary'), /community sees a summary/);
      assert.equal(submissions.length, 0);
      assert.ok((await page.innerText('.report-summary')).includes(description));
      await click('.report-summary section:last-of-type button');
      await step(2);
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
      assert.match(await page.innerText('.duplicate-comparison'), /Pothole/);
      assert.match(await page.innerText('.duplicate-comparison'), /Test issue/);
      assert.equal(await page.locator('.duplicate-comparison .match-reasons span').count(), 2);
      await check('duplicate');
      assert.ok(submissions[2].includes('requestManualReview'));
      for (const body of submissions) assert.doesNotMatch(body, /name="(hideIdentity|shareTitle)"/);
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
    if (role === 'admin') {
      await require('../server/src/models/Complaint').updateOne({ category: 'Waste' }, {
        manualReviewRequired: true, department: 'Admin Review', manualReviewReason: 'Citizen requested manual review'
      });
    }
    if (role === 'staff') {
      await require('../server/src/models/Complaint').updateOne({ category: 'Roads' }, { hideIdentity: true, anonymousAlias: 'Anonymous123456' });
    }
    await page.goto(base + '/complaints');
    await page.waitForSelector('.table-row');
    await check('list');
    if (role === 'citizen') assert.equal(await page.locator('.queue-filters').count(), 0);
    else {
      const filter = (name, value) => page.selectOption('.queue-filters [name=' + name + ']', value);
      await filter('assignment', 'Assigned');
      await page.waitForSelector('.empty-row');
      await filter('assignment', 'Unassigned');
      await filter('sort', 'Earliest deadline');
      if (role === 'admin') {
        await filter('department', 'Admin Review');
        await filter('priority', 'Medium');
        assert.equal(await page.locator('.table-row').count(), 1);
        await click('.table-row');
        await page.waitForSelector('.route-preview button');
        assert.match(await page.innerText('.detail-main'), /maya@civicai.local/);
        assert.ok(await page.isDisabled('.save-update'));
        await click('.route-preview button');
        const staff = '.edit-controls [name=assignedTo]';
        await page.selectOption(staff, { index: 1 });
        await page.selectOption('.edit-controls [name=department]', 'Drainage');
        assert.match(await page.locator(staff + ' option:checked').innerText(), /Drainage Department/);
        await page.selectOption('.edit-controls [name=department]', 'Electrical Services');
        assert.match(await page.locator(staff + ' option:checked').innerText(), /Electrical Services Department/);
        await page.selectOption('.edit-controls [name=department]', 'General Services');
        assert.equal(await page.inputValue(staff), '');
        assert.ok(await page.isDisabled(staff));
        await check('routing');
        await click('.route-preview button');
        await page.selectOption(staff, { index: 1 });
        await click('.save-update');
        await page.waitForSelector('.detail-modal', { state: 'detached' });
        await filter('department', 'Sanitation');
        await filter('assignment', 'Assigned');
        await page.locator('.queue-owner').filter({ hasText: 'Sanitation Department' }).waitFor();
        assert.equal(await page.locator('.table-row .review-needed-chip').count(), 0);
      }
      await click('.queue-filters button');
      assert.equal(await page.inputValue('.queue-filters [name=sort]'), '');
    }
    await click('.table-row');
    await page.waitForSelector('.detail-modal');
    await check('detail');
    if (role === 'staff') {
      const detail = await page.innerText('.detail-modal');
      assert.match(detail, /Anonymous123456/);
      assert.doesNotMatch(detail, /Maya Sharma|maya@civicai.local/);
      assert.ok(await page.isDisabled('.save-update'));
      await page.selectOption('.edit-controls select', 'Resolved');
      const proof = page.locator('.edit-controls input[type=file]');
      await proof.setInputFiles({ name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) });
      await page.waitForSelector('.edit-controls [role=alert]');
      assert.ok(await page.isDisabled('.save-update'));
      assert.equal(await proof.inputValue(), '');
      await page
        .locator('.edit-controls input[type=file]')
        .setInputFiles(path.join(shots, 'citizen-home.png'));
      assert.equal(await page.locator('.edit-controls [role=alert]').count(), 0);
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
      const neighbour = await require('../server/src/models/User').create({
        name: 'Neighbour', email: 'neighbour@example.test', password: crypto.randomBytes(32).toString('hex'),
      });
      await require('../server/src/models/Complaint').updateOne({ category: 'Streetlights' },
        { citizen: neighbour._id, shareTitle: true });
      await require('../server/src/models/Complaint').updateOne({ category: 'Water' },
        { citizen: neighbour._id, shareTitle: true, status: 'Resolved' });
      await page.goto(base + '/community');
      await page.waitForSelector('.vote-closed');
      const resolvedRow = page.locator('.shared-row').filter({ hasText: 'Voting closed' });
      assert.equal(await resolvedRow.locator('button').count(), 0);
      assert.match(await resolvedRow.innerText(), /Resolved/);
      await page.waitForSelector('.shared-list .vote:enabled');
      await check('community');
      await page.selectOption('.report-filters [name=category]', 'Streetlights');
      assert.equal(await page.locator('.shared-row').count(), 1);
      await click('.shared-row .follow-report');
      await page.waitForSelector('.follow-report[aria-pressed=true]');
      await page.getByRole('button', {name: /^Following/}).click();
      assert.equal(await page.locator('.shared-row').count(), 1);
      await click('.shared-row .vote');
      await page.waitForSelector('.vote-saved');
      assert.ok(await page.isDisabled('.shared-row .vote'));
      assert.match(await page.innerText('.shared-meta'), /Medium/);
      await click('.report-filters button');
      await page.selectOption('.report-filters [name=sort]', 'Most supported');
      assert.match(await page.locator('.shared-row').first().innerText(), /Streetlights/);
      await click('.community-page .filter-tabs button:nth-child(2)');
      assert.equal(await page.locator('.shared-row').count(), 1);
      await page.selectOption('.language-picker select', 'mr');
      await check('supported-marathi');
      await page.selectOption('.language-picker select', 'en');
      await click('.community-page .filter-tabs button:last-child');
      assert.ok(await page.isDisabled('.shared-row .vote'));
      assert.match(await page.innerText('.shared-row'), /Your report/);
    }
    await page.goto(base + '/profile');
    await page.waitForSelector('.profile-editor');
    const mode = page.locator('[name=anonymousMode]');
    if (role === 'citizen') {
      await page.waitForSelector('.profile-counts dd');
      const totals = (await page.locator('.profile-counts dd').allTextContents()).map(Number);
      assert.ok(totals[0] > 0 && totals[0] === totals[1] + totals[2]);
      assert.ok(!await page.isChecked('[name=showName]'));
      assert.ok(!await page.isChecked('[name=showLocality]'));
      await check('display-options');
      await click('.area-subscriptions .outline-button');
      const firstArea = page.locator('.follow-area').first();
      await firstArea.locator('select[name=city]').selectOption('Navi Mumbai');
      await firstArea.locator('select[name=area]').selectOption('Kharghar');
      await click('.area-range button:last-child');
      await click('.sector-grid [aria-label="Sector 20"]');
      await click('.sector-grid [aria-label="Sector 21"]');
      await click('.area-subscriptions .outline-button');
      const secondArea = page.locator('.follow-area').last();
      await secondArea.locator('select[name=city]').selectOption('Pune');
      await secondArea.locator('select[name=area]').selectOption('Shivajinagar');
      await page.selectOption('[name=areaAlerts]', 'urgent');
      await check('subscriptions');
      await page.selectOption('.language-picker select', 'mr');
      await check('subscriptions-marathi');
      await page.selectOption('.language-picker select', 'hi');
      await check('subscriptions-hindi');
      await page.selectOption('.language-picker select', 'en');
      await mode.check();
      assert.equal(await page.locator('[name=showName],[name=showLocality]').count(), 0);
      await click('.profile-editor button[type=submit]');
      await page.getByText(/^Anonymous\d{6}$/).waitFor();
      await page.reload();
      await mode.waitFor();
      assert.equal(await page.inputValue('[name=areaAlerts]'), 'urgent');
      assert.equal(await page.inputValue('[name=sectorNames]'), 'Sector 20, Sector 21');
      assert.equal(await secondArea.locator('select[name=area]').inputValue(), 'Shivajinagar');
      await firstArea.locator('.remove-area').click();
      const saved = page.waitForResponse(r => r.url().endsWith('/api/auth/profile') && r.request().method() === 'PATCH');
      await click('.profile-editor button[type=submit]');
      assert.ok((await saved).ok());
      await page.getByText('Profile saved', {exact:true}).first().waitFor();
      await page.reload();
      await mode.waitFor();
      assert.equal(await page.locator('.follow-area').count(), 1);
      assert.equal(await firstArea.locator('select[name=area]').inputValue(), 'Shivajinagar');
      assert.ok(await mode.isChecked());
      assert.match(await page.innerText('.alias-preview'), /^Anonymous\d{6}$/);
    } else {
      assert.equal(await mode.count(), 0);
      assert.equal(await page.locator('.area-subscriptions').count(), 0);
      assert.equal(await page.locator('.profile-counts').count(), 0);
    }
    await check('profile');
    if (role === 'admin') {
      await page.waitForSelector('.jurisdiction [name=officer] option:nth-child(2)', { state:'attached' });
      await page.selectOption('.jurisdiction [name=officer]', { index:1 });
      await page.selectOption('[name=coverage]', 'areas');
      await page.selectOption('.jurisdiction [name=city]', 'Navi Mumbai');
      await page.selectOption('.jurisdiction [name=area]', 'Kharghar');
      await click('.area-range button:last-child');
      await click('.sector-grid [aria-label="Sector 20"]');
      await check('jurisdiction');
      await click('.jurisdiction button[type=submit]');
      await page.waitForSelector('.jurisdiction li');
      assert.match(await page.innerText('.jurisdiction li'), /Sector 20/);
      await page.selectOption('[name=coverage]', 'all');
      await click('.jurisdiction button[type=submit]');
      await page.waitForSelector('.jurisdiction li', { state:'detached' });
    } else if (role === 'staff') {
      await page.waitForSelector('.jurisdiction strong');
      assert.equal(await page.locator('.jurisdiction form').count(), 0);
    } else assert.equal(await page.locator('.jurisdiction').count(), 0);
    assert.equal(await page.locator('.profile-large-avatar ~ span').first().textContent(), roleTitle);
    if (role === 'citizen') {
      const Model = require('../server/src/models/Complaint');
      const neighbour = await require('../server/src/models/User').findOne({ email: 'neighbour@example.test' });
      await Model.updateOne({ category: 'Water' }, { point: {lat: 19.0223, lng: 73.0783}, resolvedAt: new Date() });
      await Model.updateOne({ category: 'Drainage' }, {
        citizen: neighbour._id, shareTitle: true, sector: 'Sector 20',
        point: {lat: 19.0254, lng: 73.0634}, escalatedAt: new Date(),
      });
    }
    if (role === 'citizen') {
      await page.goto(base + '/community');
      await page.getByRole('button', { name: /My areas/ }).click();
      assert.equal(await page.locator('.shared-row').count(), 1);
      assert.match(await page.innerText('.shared-row'), /Shivajinagar/);
      await check('my-areas');
      await require('../server/src/models/Complaint').updateOne({ category: 'Streetlights' }, {
        $push: { updates: { communityEvent:'In Progress', message:'Test note for officers' } }
      });
      await click('.inbox-button');
      await page.locator('.inbox-filters button').filter({ hasText: 'Following' }).click();
      await page.waitForSelector('.inbox-item');
      assert.match(await page.innerText('.inbox-item'), /Work started/);
      await check('following-alert');
      await click('.inbox-item');
      await page.waitForSelector('.shared-row .follow-report[aria-pressed=true]');
      assert.equal(await page.locator('.shared-row').count(), 1);
      await click('.shared-row .follow-report');
      await page.waitForSelector('.follow-report[aria-pressed=false]');
    }
    await page.goto(base + '/map');
    await page.waitForSelector('.leaflet-container');
    await check('map');
    if (role === 'citizen') {
      await click('.my-areas');
      assert.equal(await page.locator('.map-list button').count(), 1);
      await click('.report-filters button');
      assert.equal(await page.getAttribute('.my-areas', 'aria-pressed'), 'false');
      await page.selectOption('.report-filters [name=sector]', 'Sector 20');
      await page.waitForSelector('.report-pin svg');
      assert.equal(await page.locator('.map-list button').count(), 1);
      assert.match(await page.innerText('.map-status'), /Escalated/);
      await page.locator('.report-pin').press('Enter');
      await page.waitForSelector('.map-issue[open]');
      await check('community-pin');
      await click('.map-issue .follow-report');
      await page.waitForSelector('.map-issue .follow-report[aria-pressed=true]');
      await click('.map-issue .vote');
      await page.waitForSelector('.map-issue .vote-saved');
      await page.keyboard.press('Escape');
      await click('.report-filters button');
      await page.selectOption('.report-filters [name=status]', 'Resolved');
      await click('.map-list button');
      await page.waitForSelector('.map-issue .vote-closed');
      await click('.map-issue header button');
      // Simulate the last seconds of the 24-hour window without waiting a day.
      await require('../server/src/models/Complaint').updateOne({ category: 'Water' },
        { resolvedAt: new Date(Date.now() - 86400000 + 2300) });
      await click('.map-summary button');
      await page.waitForSelector('.map-list button');
      await page.waitForSelector('.map-list button', { state: 'detached' });
      assert.equal(await page.locator('.report-pin').count(), 0);
      await click('.report-filters button');
      await click('.map-card .filter-tabs button:last-child');
      await check('community-heat');
      await click('.map-scope button:last-child');
      await page.waitForSelector('.report-pin');
      const count = await page.locator('.map-list button').count();
      assert.ok(count > 1);
      assert.equal(await page.innerText('.report-pin'), String(count));
      await click('.report-pin');
      await page.waitForSelector('.pin-reports button');
      assert.equal(await page.locator('.pin-reports button').count(), count);
      await check('grouped-pin');
      await click('.pin-reports button');
      await page.waitForSelector('.detail-modal');
      await click('.modal-close');
      await page.selectOption('.report-filters [name=category]', 'Roads');
      await page.waitForSelector('.report-pin svg');
      assert.equal(await page.locator('.map-list button').count(), 1);
      await click('.map-summary button');
      await page.locator('.report-pin').press('Enter');
      await page.waitForSelector('.detail-modal');
      assert.match(await page.innerText('.detail-modal'), /Pothole near the community park/);
      await click('.modal-close');
      await click('.report-filters button');
      assert.equal(await page.locator('.map-list button').count(), count);
    }
    await click('.map-card .filter-tabs button:last-child');
    await check('heatmap');
    await page.setViewportSize({ width: 667, height: 375 });
    await click('.desk-top > button');
    await page.locator('.desk-drawer nav button').last().scrollIntoViewIfNeeded();
    await page.keyboard.press('Escape');
    await click('.desk-account');
    await click('.desk-popup button:last-child');
    await page.waitForSelector('.demo-actions');
    if (role === 'staff') {
      for (const category of ['Drainage','Streetlights']) {
        await page.selectOption('[name=demoRole]', 'staff');
        await page.selectOption('[name=demoDepartment]', category);
        await page.locator('input[type=password]').fill(process.env['DEMO_' + category.toUpperCase() + '_PASSWORD']);
        await click('.demo-actions button');
        await page.waitForSelector('.recent-entry');
        assert.match(await page.locator('.recent-entry').first().innerText(),
          category === 'Drainage' ? /Drain blocked/ : /Streetlight out/);
        await click('.desk-account');
        await click('.desk-popup button:last-child');
        await page.waitForSelector('.demo-actions');
      }
    }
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
