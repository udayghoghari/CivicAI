const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const path = require('node:path');
const fs = require('node:fs/promises');
const mongoose = require('mongoose');
const sharp = require('sharp');
for (const key of ['ADMIN','MAYA','ROADS','WASTE','WATER','DRAINAGE','STREETLIGHTS']) process.env['DEMO_' + key + '_PASSWORD'] = require('node:crypto').randomBytes(18).toString('hex');
process.env.JWT_SECRET = randomBytes(32).toString('hex');
const app = require('../src/index');
const Complaint = require('../src/models/Complaint');

test('demo setup, account permissions, repair evidence and voting', async t => {
  // Never use the configured project database for test data.
  const db = 'civicai_test_' + randomBytes(16).toString('hex');
  const uri = 'mongodb://127.0.0.1:27017/' + db;
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 3500 });
  const server = app.listen(0, '127.0.0.1');
  const files = new Set();
  t.after(async () => {
    server.close();
    try {
      if (mongoose.connection.name !== db || !/^civicai_test_[a-f0-9]{32}$/.test(db))
        throw new Error('Unexpected database, skipping cleanup');
      await mongoose.connection.dropDatabase();
      for (const file of files) {
        assert.match(file, /^\/uploads\/\d+-[a-z0-9]+\.png$/);
        await fs.unlink(path.join(__dirname, '../uploads', path.basename(file)));
      }
    } finally {
      await mongoose.disconnect();
    }
  });
  await once(server, 'listening');
  const api = 'http://127.0.0.1:' + server.address().port + '/api';
  async function call(route, token, method = 'GET', data, expected = 200) {
    const headers = token ? { Authorization: 'Bearer ' + token } : {};
    const multipart = data instanceof FormData;
    if (data && !multipart) headers['Content-Type'] = 'application/json';
    const response = await fetch(api + route, {
      method, headers, body: multipart ? data : JSON.stringify(data)
    });
    const body = await response.json();
    if (body.complaint?.resolutionPhoto) files.add(body.complaint.resolutionPhoto);
    if (method === 'POST' && route === '/complaints' && body.complaint?.imageUrl) files.add(body.complaint.imageUrl);
    assert.equal(response.status, expected, method + ' ' + route + ' ' + (body.message || ''));
    return body;
  }
  const seed = () => execFileSync(process.execPath, [path.resolve(__dirname, '../src/seed.js')], {
    env: { ...process.env, MONGODB_URI: uri }, windowsHide: true
  });
  await Complaint.init();
  seed();
  const User = require('../src/models/User');
  const bcrypt = require('bcryptjs');
  const legacy = await bcrypt.hash('CivicAI123!', 10);
  await User.updateOne({ email: 'roads@civicai.local' }, { password: legacy });
  const customPassword = randomBytes(18).toString('hex');
  const custom = await bcrypt.hash(customPassword, 10);
  await User.updateOne({ email: 'waste@civicai.local' }, { password: custom });
  const { categories, departmentFor } = require('../src/complaintOptions');
  assert.deepEqual(Complaint.schema.path('category').enumValues, categories);
  const examples = await Complaint.find().select('category department');
  assert.deepEqual(examples.map(c => c.category).sort(), [...categories].sort());
  for (const example of examples) assert.equal(example.department, departmentFor[example.category]);
  await t.test('officers-only upgrade preserves accounts, coverage and complaint history on repeat runs', async () => {
    const upgrade = () => execFileSync(process.execPath, [path.resolve(__dirname, '../src/seed.js'), '--officers-only'], {
      env: { ...process.env, MONGODB_URI: uri }, windowsHide: true,
    });
    // Reproduce a pre-upgrade installation in the isolated test database.
    await User.deleteMany({email: {$in: ['drainage@civicai.local','streetlights@civicai.local']}});
    const waste = { email:'waste@civicai.local' };
    await User.updateOne(waste, { jurisdiction:[{city:'Pune',area:'Baner',sectors:[]}] });
    const accounts = () => User.find().sort('_id').lean();
    const before = await accounts();
    const reports = await Complaint.find().sort('_id').lean();
    upgrade();
    const after = await accounts();
    assert.equal(after.length, before.length + 2);
    for (const original of before)
      assert.deepEqual(after.find(row => row.email === original.email), original);
    upgrade();
    assert.deepEqual(await accounts(), after);
    assert.deepEqual(await Complaint.find().sort('_id').lean(), reports);
    await User.updateOne(waste, { jurisdiction:[] });
  });
  const first = await Complaint.findOne();
  await Complaint.updateOne({ _id: first._id }, { $unset: {reference: 1}, $set: {priority: 'Low'} });
  seed();
  assert.equal((await User.findOne({ email:'waste@civicai.local' })).password, custom);
  assert.equal(await Complaint.countDocuments(), 6);
  assert.equal((await Complaint.distinct('reference')).filter(Boolean).length, 6);
  assert.equal((await Complaint.findById(first._id)).priority, 'Low');
  await call('/auth/login', null, 'POST', {email:'admin@civicai.local',password:'CivicAI123!'}, 401);
  await call('/auth/register', null, 'POST', {name:'Test',email:'extra@civicai.local',password:'test-only'}, 400);
  const login = async name => (await call('/auth/login', null, 'POST', {
    email: name + '@civicai.local', password: name === 'waste' ? customPassword : process.env['DEMO_' + name.toUpperCase() + '_PASSWORD']
  })).token;
  const [resident, staff, admin, water] = await Promise.all(['maya','roads','admin','water'].map(login));
  await t.test('all five main departments can sign in and receive only matching complaints', async () => {
    const { automaticOwner } = require('../src/services/jurisdiction');
    const team = (await call('/complaints/staff', admin)).staff;
    assert.equal(team.length, 5);
    for (const category of ['Roads','Waste','Water','Drainage','Streetlights']) {
      const token = await login(category.toLowerCase());
      const {user} = await call('/auth/me', token);
      assert.equal(user.role, 'staff');
      assert.equal(user.department, departmentFor[category]);
      const {complaints} = await call('/complaints', token);
      assert.deepEqual(complaints.map(c => c.category), [category]);
      assert.equal(String(await automaticOwner(complaints[0], user.department)), user.id);
      const other = examples.find(c => c.category !== category);
      await call('/complaints/' + other.id, token, 'GET', undefined, 403);
    }
    assert.ok(!team.some(person => person.department === departmentFor.Other));
  });
  await call('/complaints', null, 'GET', undefined, 401);
  await call('/complaints/stats', resident, 'GET', undefined, 403);
  assert.equal((await call('/complaints/stats', admin)).stats.total, 6);
  assert.equal((await call('/complaints?search=%28', resident)).complaints.length, 0);
  await call('/complaints/bad-id/feedback', resident, 'POST', {action:'confirm'}, 400);
  const repair = await Complaint.findOne({ status: 'Resolved' });
  const route = '/complaints/' + repair.id;
  await call(route, staff, 'GET', undefined, 403);
  await call(route + '/feedback', resident, 'POST', { action:'confirm' }, 409);
  const proof = new FormData();
  const png = await sharp({create:{ width:12, height:12, channels:3, background:'green' }}).withMetadata().png().toBuffer();
  proof.append('status', 'Resolved');
  proof.append('proof', new Blob([png], {type:'image/png'}), 'test.png');
  const missing = await call(route, water, 'PATCH', proof, 409);
  assert.equal(missing.result, 'missing_original');
  proof.append('acknowledgeRepair', missing.result);
  proof.append('message', 'Checked the pipe on site.');
  await call(route, water, 'PATCH', proof);
  await call(route + '/feedback', resident, 'POST', {action:'confirm'});
  await call(route + '/feedback', resident, 'POST', {action:'reopen', note:'test'}, 409);
  const issue = await Complaint.findOneAndUpdate({ category:'Roads' }, {shareTitle:true, priority:'Low'});
  const vote = '/complaints/' + issue.id + '/support';
  await call(vote, resident, 'POST', undefined, 409);
  const supporters = await Promise.all([1,2,3].map(async i => (await call('/auth/register', null, 'POST',
    {name:'Test', email:'test' + i + '@example.test', password:'test-only'}, 201)).token));
  assert.equal((await call(vote, supporters[0], 'POST')).priority, 'Medium');
  const medium = await Complaint.findById(issue.id);
  assert.equal(medium.dueAt - medium.deadlineStartedAt, 72 * 3600000);
  await call(vote, supporters[0], 'POST', undefined, 409);
  await Promise.all(supporters.slice(1).map(token => call(vote, token, 'POST')));
  const updated = (await call('/complaints/' + issue.id, staff)).complaint;
  assert.equal(updated.supportCount, 3);
  assert.equal(updated.priority, 'High');
  assert.equal(Date.parse(updated.dueAt) - medium.deadlineStartedAt, 24 * 3600000);
  assert.ok(!('supporters' in updated));

  await t.test('private subscriptions match the same city, locality and selected sectors', async () => {
    const token = supporters[0];
    const profile = (await call('/auth/me', token)).user;
    const save = (subscriptions, code = 200) => call('/auth/profile', token, 'PATCH',
      { ...profile, subscriptions }, code);
    const area = { city: ' Pune ', area: 'Kothrud', sectors: [] };
    const custom = { city: 'Navi   Mumbai', area: 'Kharghar', sectors: ['20', 'Sector 20', '२१', 'Central Park'] };
    const saved = (await save([area, custom])).user.subscriptions;
    assert.deepEqual(saved[1], { city: 'Navi Mumbai', area: 'Kharghar', sectors: ['Sector 20','Sector 21','Central Park'] });
    const { followsIssue } = require('../src/services/subscriptions');
    const issueIn = (city, area, sector) => followsIssue(saved, { city, area, sector });
    assert.ok(issueIn('pune','Kothrud',''));
    assert.ok(issueIn('Navi Mumbai','KHARGHAR','Sec. 20'));
    assert.ok(issueIn('Navi Mumbai','Kharghar','central park'));
    assert.ok(!issueIn('Navi Mumbai','Kharghar',''));
    assert.ok(!issueIn('Navi Mumbai','Kharghar','Sector 2'));
    assert.ok(!issueIn('Mumbai','Kharghar','Sector 20'));
    for (const invalid of [null, {}, [area, { ...area, city:'pune' }], [{ ...area, sectors:[' '] }], [null]])
      await save(invalid, 400);
    assert.deepEqual((await call('/auth/me', token)).user.subscriptions, saved);
    assert.deepEqual((await call('/auth/me', supporters[1])).user.subscriptions, []);
    for (const suffix of ['', '?view=map']) {
      const list = async who => (await call('/complaints/community' + suffix, who)).reports.find(c => c.id === issue.id);
      assert.equal((await list(token)).inMyAreas, true);
      assert.equal((await list(supporters[1])).inMyAreas, false);
      assert.ok(!('subscriptions' in await list(token)));
    }
    assert.ok(!('subscriptions' in (await call('/auth/me', staff)).user));
    assert.deepEqual((await save([])).user.subscriptions, []);
  });

  await t.test('profile totals are private and exclude votes on someone else’s issues', async () => {
    await call('/complaints/my-summary', staff, 'GET', undefined, 403);
    await call('/complaints/my-summary', admin, 'GET', undefined, 403);
    assert.deepEqual(await call('/complaints/my-summary', resident), { submitted: 6, resolved: 1, open: 5 });
    assert.deepEqual(await call('/complaints/my-summary?citizen=' + issue.citizen, supporters[0]),
      { submitted: 0, resolved: 0, open: 0 });
  });

  await t.test('category correction and explicit admin review are separate choices', async sub => {
    const originalFetch = global.fetch;
    let photoCategory = 'Roads';
    let subject = 'public_scene';
    let comparison = { afterFrame: 'site_photo', site: 'different', change: 'fixed' };
    sub.mock.method(global, 'fetch', async (url, options) => {
      if (url.startsWith(api + '/')) return originalFetch(url, options);
      if (url.endsWith('/predict')) return Response.json({ category: 'Roads', confidence: .95 });
      if (url.endsWith('/verify-image')) return Response.json({ aiGeneratedScore: .1 });
      const { model, messages, format } = JSON.parse(options.body);
      const output = format.properties.worse ? { first: 'Hole', second: 'Filled', worse: 'first' }
        : format.properties.afterFrame ? comparison : messages[1].images
        ? { subject, defect: photoCategory === 'Roads' ? 'damaged_road_or_pavement' : 'discarded_garbage', evidence: 'clear', scene: 'Test street scene' }
        : format.properties.description
          ? { description: 'There is a pothole. Please repair it.' }
          : { category: 'Roads', state: 'issue', impact: 'routine' };
      return Response.json({ model, done: true, message: { content: JSON.stringify(output) } });
    });
    const report = (category, requestManualReview = 'false') => {
      const data = new FormData();
      data.append('image', new Blob([png], { type: 'image/png' }), 'road.png');
      for (const [key, value] of Object.entries({ title: 'Pothole', description: 'Hole in the road',
        city: 'Pune', area: 'Kothrud', category, requestManualReview })) data.append(key, value);
      return data;
    };
    const mislabeled = report('Roads');
    mislabeled.set('image', new Blob([png], {type:'image/jpeg'}), 'wrong.jpg');
    await call('/complaints/verify-image', resident, 'POST', mislabeled, 400);
    const before = await Complaint.countDocuments();
    subject = 'screen_or_document';
    const unrelated = await call('/complaints/verify-image', resident, 'POST', report('Roads'));
    assert.equal(unrelated.draft, null);
    const screenshot = await call('/complaints', resident, 'POST', report('Roads'), 409);
    assert.equal(screenshot.imageCategory.category, 'Unrelated photo');
    assert.equal(await Complaint.countDocuments(), before);
    subject = 'public_scene';
    const preview = await call('/complaints/verify-image', resident, 'POST', report('Roads'));
    assert.equal(preview.draft, 'There is a pothole. Please repair it.');
    assert.equal(await Complaint.countDocuments(), before);
    const choice = await call('/complaints', resident, 'POST', report('Waste'), 409);
    assert.equal(choice.code, 'REVIEW_CHOICE_REQUIRED');
    assert.equal(choice.prediction.category, 'Roads');
    assert.equal(choice.imageCategory.category, 'Roads');
    assert.equal(await Complaint.countDocuments(), before);
    const edited = report('Roads');
    edited.set('description', 'Please repair the pothole beside the bus stop.');
    const corrected = await call('/complaints', resident, 'POST', edited, 201);
    assert.equal(corrected.complaint.description, edited.get('description'));
    assert.equal(corrected.complaint.department, 'Roads & Transport');
    assert.equal(corrected.complaint.manualReviewRequired, false);
    async function checkPhoto(url, token, expected) {
      const response = await originalFetch(new URL(url, api), {
        headers: token ? { Authorization: 'Bearer ' + token } : {}
      });
      assert.equal(response.status, expected);
      assert.match(response.headers.get('cache-control'), /no-store/);
      if (expected === 200) {
        const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
        assert.equal(metadata.exif, undefined);
      }
    }
    const photo = corrected.complaint.imageUrl;
    const officerId = (await call('/auth/me', staff)).user.id;
    assert.equal(corrected.complaint.assignedTo, officerId);
    const coveragePath = '/complaints/staff/' + officerId + '/jurisdiction';
    await call(coveragePath, admin, 'PATCH', {
      departmentWide:false, jurisdiction:[{city:'Test city', area:'Far away', sectors:[]}],
    });
    await checkPhoto(photo, staff, 404);
    await call(coveragePath, admin, 'PATCH', {departmentWide:true, jurisdiction:[]});
    await checkPhoto(photo, null, 401);
    for (const token of [water, supporters[0]]) await checkPhoto(photo, token, 404);
    for (const token of [admin, resident, staff]) await checkPhoto(photo, token, 200);
    const disk = await sharp(path.join(__dirname, '../uploads', path.basename(photo))).metadata();
    assert.equal(disk.exif, undefined);
    assert.ok((await call('/complaints', admin)).complaints.every(c => !c.citizen.email));
    const repairRoute = '/complaints/' + corrected.complaint._id;
    await call(repairRoute, staff, 'PATCH', proof, 400);
    const blue = await sharp({create:{ width:12, height:12, channels:3, background:'blue' }}).png().toBuffer();
    const after = new FormData();
    after.append('status','Resolved');
    after.append('proof',new Blob([blue], {type:'image/png'}),'after.png');
    await call(repairRoute, water, 'PATCH', after, 403);
    const warning = await call(repairRoute, staff, 'PATCH', after, 409);
    assert.equal(warning.result, 'different_site');
    assert.equal((await Complaint.findById(corrected.complaint._id)).status, 'Pending');
    after.set('acknowledgeRepair', warning.result);
    await call(repairRoute, staff, 'PATCH', after, 409);
    after.set('message','Checked the repaired road on site.');
    const override = await call(repairRoute, staff, 'PATCH', after);
    await checkPhoto(override.complaint.resolutionPhoto, resident, 200);
    await checkPhoto(override.complaint.resolutionPhoto, supporters[0], 404);
    assert.equal(override.complaint.repairReview.staffNote, after.get('message'));
    assert.deepEqual(await call('/complaints/my-summary', resident), { submitted: 7, resolved: 2, open: 5 });
    await call(repairRoute + '/feedback', resident, 'POST', { action:'reopen', note:'Still broken' });
    assert.deepEqual(await call('/complaints/my-summary', resident), { submitted: 7, resolved: 1, open: 6 });
    comparison = { afterFrame: 'site_photo', site: 'same', change: 'fixed', beforeDamage: 'visible',
      landmarks: 'Same kerb and crossing', observation: 'The hole was filled.' };
    after.delete('message');
    after.delete('acknowledgeRepair');
    await call(repairRoute, staff, 'PATCH', after, 400);
    const fresh = await sharp({create:{ width:12, height:12, channels:3, background:'red' }}).png().toBuffer();
    after.set('proof', new Blob([fresh], {type:'image/png'}), 'new.png');
    const repaired = await call(repairRoute, staff, 'PATCH', after);
    assert.equal(repaired.complaint.repairReview.result, 'fixed');
    assert.ok(repaired.complaint.resolvedAt);
    assert.ok(!repaired.complaint.repairReview.staffNote);
    assert.ok(!repaired.complaint.confirmedAt);
    await call(repairRoute + '/feedback', resident, 'POST', { action:'confirm' });
    photoCategory = 'Waste';
    const conflict = await call('/complaints', resident, 'POST', report('Roads'), 409);
    assert.equal(conflict.imageCategory.category, 'Waste');
    assert.equal(await Complaint.countDocuments(), before + 1);
    const requested = await call('/complaints', resident, 'POST', report('Roads', 'true'), 201);
    await checkPhoto(requested.complaint.imageUrl, staff, 404);
    await checkPhoto(requested.complaint.imageUrl, admin, 200);
    assert.equal(requested.complaint.department, 'Admin Review');
    assert.match(requested.complaint.manualReviewReason, /Citizen requested manual review/);
    assert.equal(await Complaint.countDocuments(), before + 2);

    const shared = report('Roads');
    const profile = (await call('/auth/me', resident)).user;
    const setMode = async anonymousMode => (await call('/auth/profile', resident, 'PATCH',
      { ...profile, anonymousMode, anonymousAlias: 'spoofed' })).user;
    const consent = await call('/auth/profile', resident, 'PATCH', {
      ...profile, showName: true, showLocality: true, area: 'Kothrud', sector: 'Sector 16',
      address: 'Private home', homeAddress: 'Private home'
    });
    assert.equal(consent.user.address, undefined);
    assert.equal(consent.user.homeAddress, undefined);
    assert.ok(consent.user.showName && consent.user.showLocality);
    const masked = await setMode(true);
    assert.ok(!masked.showName && !masked.showLocality);
    assert.match(masked.anonymousAlias, /^Anonymous\d{6}$/);
    assert.equal((await call('/auth/me', resident)).user.anonymousMode, true);
    shared.set('expectedAnonymous', 'false');
    await call('/complaints', resident, 'POST', shared, 409);
    shared.delete('expectedAnonymous');
    shared.set('title', 'Pothole near school');
    shared.set('sector', 'Sector 16');
    shared.set('lat', '19.04');
    shared.set('lng', '73.07');
    photoCategory = 'Roads';
    const original = (await call('/complaints', resident, 'POST', shared, 201)).complaint;
    assert.equal(original.hideIdentity, true);
    assert.equal(original.shareTitle, true);
    assert.equal(original.anonymousAlias, masked.anonymousAlias);
    await setMode(false);
    assert.equal((await setMode(true)).anonymousAlias, masked.anonymousAlias);
    await setMode(false);
    const pathToReport = '/complaints/' + original._id;
    const mapEntry = async () => (await call('/complaints/community?view=map', supporters[0]))
      .reports.find(item => item.id === original._id);
    await sub.test('community map exposes an approximate pin without private report data', async () => {
      await call('/complaints/community?view=map', staff, 'GET', undefined, 403);
      const pin = await mapEntry();
      assert.equal(pin.anonymousAlias, masked.anonymousAlias);
      assert.equal(pin.status, 'Pending');
      assert.ok(Math.abs(pin.approximatePoint.lat - 19.04) <= 0.0011);
      assert.ok(Math.abs(pin.approximatePoint.lng - 73.07) <= 0.0011);
      assert.notDeepEqual(pin.approximatePoint, original.point);
      for (const field of ['point','citizen','supporters','imageUrl','address','description','phone','email','updates'])
        assert.ok(!(field in pin));
    });
    const communityEntry = async () => (await call('/complaints/community', supporters[0]))
      .reports.find(item => item.id === original._id);
    await sub.test('identity protection covers lists, detail, activity, edits and public summaries', async () => {
      const owner = (await call(pathToReport, resident)).complaint;
      const municipal = (await call(pathToReport, admin)).complaint;
      assert.equal(municipal.citizen.email, 'maya@civicai.local');
      assert.equal(municipal.citizen._id, owner.citizen._id);
      assert.equal(municipal.updates[0].by.name, owner.citizen.name);
      await call(pathToReport, supporters[0], 'GET', undefined, 403);
      const queue = (await call('/complaints', staff)).complaints;
      assert.ok(queue.find(c => c._id === issue.id).citizen.name);
      const visible = queue.find(c => c._id === original._id);
      const edited = await call(pathToReport, staff, 'PATCH', {status:'In Progress'});
      for (const item of [visible, edited.complaint, (await call(pathToReport, staff)).complaint]) {
        assert.equal(item.citizen, null);
        assert.ok(!item.updates[0].by);
        assert.ok(!JSON.stringify(item).includes(owner.citizen._id));
        assert.ok(!JSON.stringify(item).includes(owner.citizen.name));
      }
      const summary = await communityEntry();
      assert.equal(summary.reference, original.reference);
      assert.equal(summary.anonymousAlias, masked.anonymousAlias);
      assert.ok(!summary.publicName && !summary.publicLocality);
      assert.ok(!municipal.citizen.address && !municipal.citizen.homeAddress);
      assert.ok(!municipal.citizen.area && !municipal.citizen.sector);
      assert.equal(edited.complaint.anonymousAlias, masked.anonymousAlias);
      assert.equal(summary.status, 'In Progress');
      for (const key of ['hideIdentity','citizen','supporters','updates','point','description','imageUrl','address'])
        assert.ok(!(key in summary));
    });
    const search = { city:'Pune', area:'Kothrud', sector:'Sector 16', category:'Roads',
      title:'शाळेजवळ खड्डा आहे', lat:19.04, lng:73.07 };
    const nearby = async () => (await call('/complaints/nearby', supporters[0], 'POST', search)).reports;
    const matches = await nearby();
    assert.equal(matches.length, 1);
    assert.equal(matches[0].strong, true);
    for (const key of ['description','address','citizen','point','imageUrl','photoHash'])
      assert.ok(!(key in matches[0]));
    shared.set('title', search.title);
    const duplicate = await call('/complaints', supporters[0], 'POST', shared, 409);
    assert.equal(duplicate.code, 'POSSIBLE_DUPLICATE');
    assert.equal(duplicate.report.id, original._id);
    assert.equal(await Complaint.countDocuments(), before + 3);
    await call('/complaints/' + original._id + '/support', supporters[0], 'POST');
    assert.equal((await nearby())[0].supported, true);
    for (const change of [{shareTitle:false}, {shareTitle:true, manualReviewRequired:true},
      {manualReviewRequired:false, status:'Resolved'}]) {
      await Complaint.updateOne({_id:original._id},change);
      assert.deepEqual(await nearby(), []);
      await call(pathToReport + '/support', supporters[2], 'POST', undefined, 409);
      const item = await communityEntry();
      const pin = await mapEntry();
      if (change.status === 'Resolved') {
        assert.equal(item.status, 'Resolved');
        assert.equal(pin.status, 'Resolved');
        assert.equal(pin.escalated, false);
        assert.equal(item.count, 1);
      } else {
        assert.equal(item, undefined);
        assert.equal(pin, undefined);
      }
    }
    await sub.test('expired repairs leave the community map only, even after an edit', async () => {
      await Complaint.updateOne({ _id: original._id }, { resolvedAt: new Date(Date.now() - 86400000) });
      assert.equal(await mapEntry(), undefined);
      assert.equal((await communityEntry()).status, 'Resolved');
      assert.equal((await call(pathToReport, resident)).complaint.status, 'Resolved');
    });
    await call(pathToReport + '/feedback', resident, 'POST', {action:'reopen', note:'Still broken'});
    assert.equal((await mapEntry()).status, 'In Progress');
    assert.equal((await mapEntry()).mapExpiresAt, undefined);
    const reopened = (await call(pathToReport, staff)).complaint;
    assert.ok(!reopened.updates.at(-1).by);
    assert.equal((await communityEntry()).status, 'In Progress');
    await Complaint.updateOne({_id:original._id},{status:'Pending'});
    shared.set('separateFrom', original._id);
    const normal = (await call('/complaints', supporters[1], 'POST', shared, 201)).complaint;
    assert.ok(normal.shareTitle && !normal.hideIdentity && !normal.anonymousAlias);
    assert.ok(!normal.publicName && !normal.publicLocality);
    assert.equal(await Complaint.countDocuments(), before + 4);
    await call('/auth/profile', resident, 'PATCH', { ...profile, showName: true, showLocality: true,
      area: 'Baner', sector: 'Sector 7', phone: '1234567890' });
    const separate = report('Roads');
    separate.set('city', 'Mumbai');
    const named = (await call('/complaints', resident, 'POST', separate, 201)).complaint;
    const entry = (await call('/complaints/community', supporters[0])).reports.find(r => r.id === named._id);
    assert.equal(entry.publicName, profile.name);
    assert.equal(entry.publicLocality, 'Baner, Sector 7');
    assert.ok(!entry.phone && !entry.email && !entry.address && !entry.anonymousAlias);
    assert.equal((await communityEntry()).anonymousAlias, masked.anonymousAlias);
  });

  await t.test('one escalation per deadline, scoped notifications and independent read state', async () => {
    const { escalateOverdue } = require('../src/services/escalation');
    const now = new Date();
    const defaults = {
      citizen: issue.citizen, title: 'Late repair', description: 'Broken pavement',
      city: 'Pune', area: 'Kothrud', department: 'Roads & Transport',
      category: 'Roads', priority: 'Low', dueAt: new Date(now.getTime() - 5000),
    };
    const late = await Complaint.create(defaults);
    const held = await Complaint.create({ ...defaults, manualReviewRequired: true });
    const done = await Complaint.create({ ...defaults, status: 'Resolved' });
    const future = await Complaint.create({ ...defaults, dueAt: new Date(now.getTime() + 3600000) });
    const counts = await Promise.all([escalateOverdue(now), escalateOverdue(now)]);
    assert.equal(counts[0] + counts[1], 2);
    assert.equal(await escalateOverdue(now), 0);
    for (const id of [done.id, future.id]) assert.ok(!(await Complaint.findById(id)).escalatedAt);
    const updated = await Complaint.findById(late.id);
    assert.equal(updated.priority, 'High');
    assert.equal(updated.status, 'Pending');
    assert.equal(updated.updates.length, 1);
    const inbox = async token => (await call('/notifications', token)).items;
    const alerts = async (token, doc) => (await inbox(token)).filter(item => item.complaintId === doc.id);
    await call('/notifications', null, 'GET', undefined, 401);
    const [entry] = await alerts(admin, late);
    assert.equal(entry.escalation, true);
    assert.ok(!('by' in entry));
    const detail = await call('/complaints/' + late.id, resident);
    assert.equal(detail.complaint.updates[0].escalation, true);
    await Complaint.updateOne({ _id: future.id }, { $push: { updates: {
      by: issue.citizen, message: entry.message,
    } } });
    assert.equal((await alerts(admin, future))[0].escalation, false);
    assert.equal(entry.read, false);
    assert.equal((await alerts(resident, late)).length, 1);
    assert.equal((await alerts(staff, late)).length, 1);
    assert.equal((await alerts(staff, held)).length, 0);
    assert.equal((await alerts(water, late)).length, 0);
    assert.equal((await alerts(supporters[0], late)).length, 0);
    assert.deepEqual((await call('/notifications/read', water, 'POST', { ids: [entry.id] })).marked, []);
    await call('/notifications/read', admin, 'POST', { ids: [entry.id] });
    assert.equal((await alerts(admin, late))[0].read, true);
    assert.equal((await alerts(resident, late))[0].read, false);
    const ids = (await inbox(resident)).map(item => item.id);
    await call('/notifications/read', resident, 'POST', { ids });
    assert.ok((await inbox(resident)).every(item => item.read));
    await Complaint.updateOne({ _id: late.id }, { status: 'Resolved' });
    await call('/complaints/' + late.id + '/feedback', resident, 'POST', { action:'reopen', note:'Broken' });
    const reopened = await Complaint.findById(late.id);
    assert.ok(!reopened.escalatedAt && reopened.dueAt > now);
    assert.equal(reopened.dueAt - reopened.deadlineStartedAt, 86400000);
    assert.ok(!reopened.warnedAt);
    await escalateOverdue(reopened.dueAt);
    assert.equal((await alerts(resident, late)).filter(item => item.escalation).length, 2);
    assert.equal((await alerts(resident, late)).filter(item => !item.read).length, 1);
  });
  await t.test('priority windows, one warning at 75%, and no warning after expiry', async () => {
    const { deadlineFor } = require('../src/services/deadlines');
    const { warnApproaching, escalateOverdue } = require('../src/services/escalation');
    const hour = 3600000;
    const start = new Date(Date.now() + 30 * 24 * hour);
    for (const [priority, hours] of [['High', 24], ['Medium', 72], ['Low', 168]]) {
      const record = await Complaint.create({
        citizen: issue.citizen, title: 'Repair window', description: 'Repair the road',
        area: 'Kothrud', category: 'Roads', department: 'Roads & Transport',
        priority, ...deadlineFor(priority, start),
      });
      assert.equal(record.dueAt - start, hours * hour);
      const at = new Date(start.getTime() + hours * hour * 0.75);
      await warnApproaching(new Date(at.getTime() - 1));
      assert.ok(!(await Complaint.findById(record.id)).warnedAt);
      await Promise.all([warnApproaching(at), warnApproaching(at)]);
      const warned = await Complaint.findById(record.id);
      assert.equal(warned.updates.length, 1);
      assert.match(warned.updates[0].message, /75%/);
      assert.equal(warned.priority, priority);
      assert.ok(!warned.escalatedAt);
      await escalateOverdue(record.dueAt);
      const missed = await Complaint.findById(record.id);
      assert.equal(missed.priority, 'High');
      assert.equal(missed.updates.length, 2);
      assert.ok(missed.escalatedAt);
      await call('/complaints/' + record.id, admin, 'PATCH', { priority:'Low' }, 400);
    }
    const old = new Date(Date.now() - 26 * hour);
    const change = await Complaint.create({
      citizen: issue.citizen, title: 'Older repair', description: 'Repair the road',
      area: 'Kothrud', priority: 'Low', ...deadlineFor('Low', old),
    });
    const route = '/complaints/' + change.id;
    const promoted = (await call(route, admin, 'PATCH', { priority:'High' })).complaint;
    assert.equal(Date.parse(promoted.dueAt) - old, 24 * hour);
    await warnApproaching();
    assert.ok(!(await Complaint.findById(change.id)).warnedAt);
    await escalateOverdue();
    assert.ok((await Complaint.findById(change.id)).escalatedAt);
  });
  await t.test('area alerts and follows use only public events, once per viewer', async () => {
    const [local, outside] = supporters;
    const profile = (await call('/auth/me', local)).user;
    const configure = areaAlerts => call('/auth/profile', local, 'PATCH', {
      ...profile, subscriptions: [{city:'Navi Mumbai', area:'Kharghar', sectors:['20']}], areaAlerts,
    });
    await configure('all');
    const fields = {
      citizen: issue.citizen, title: 'Broken footpath', description: 'hidden description',
      city: 'Navi Mumbai', area: 'Kharghar', sector: 'Sector 20', category: 'Roads',
      department: 'Roads & Transport', priority: 'Medium', shareTitle: true, hideIdentity: true,
      updates: [{ message: 'private content', communityEvent: 'new', by: issue.citizen }],
    };
    const doc = await Complaint.create(fields);
    const route = '/complaints/' + doc.id;
    const alerts = async token => (await call('/notifications', token)).items.filter(i => i.community);
    const different = await Complaint.create({ ...fields, sector:'Sector 21' });
    const held = await Complaint.create({ ...fields, manualReviewRequired:true });
    const privateReport = await Complaint.create({ ...fields, shareTitle:false });
    for (const report of [held, privateReport])
      await call('/complaints/' + report.id + '/follow', local, 'PUT', undefined, 409);
    await call(route + '/follow', resident, 'PUT', undefined, 409);
    await call(route + '/follow', staff, 'PUT', undefined, 403);
    assert.deepEqual((await alerts(local)).map(item => item.complaintId), [doc.id]);
    assert.equal((await alerts(outside)).length, 0);
    await call(route + '/follow', local, 'PUT');
    await call(route + '/follow', local, 'PUT');
    await call(route + '/follow', outside, 'PUT');
    assert.equal((await alerts(outside)).length, 0);
    await call(route, staff, 'PATCH', { status:'In Progress', message:'private staff note' });
    await call(route, staff, 'PATCH', { message:'private second note' });
    const both = await alerts(local);
    assert.equal(both.length, 2);
    assert.ok(both[0].nearby && both[0].followed);
    assert.equal(both[0].message, 'Work started');
    assert.doesNotMatch(JSON.stringify(both), /private|hidden|@civicai/);
    assert.equal((await alerts(outside)).length, 1);
    assert.equal((await Complaint.findById(doc.id)).supporters.length, 0);
    await call('/notifications/read', local, 'POST', { ids:[both[0].id] });
    assert.equal((await alerts(local))[0].read, true);
    assert.equal((await alerts(outside))[0].read, false);
    await call(route + '/follow', local, 'DELETE');
    await configure('urgent');
    assert.equal((await alerts(local)).length, 0);
    await call(route, admin, 'PATCH', { priority:'High' });
    assert.equal((await alerts(local))[0].message, 'Priority raised to High');
    await call('/complaints/' + held.id, admin, 'PATCH', {
      manualReviewComplete: true, category: 'Roads', department: 'Roads & Transport',
      priority: 'High', status: 'Pending', message:'private routing note',
    });
    const released = (await alerts(local)).filter(i => i.complaintId === held.id);
    assert.equal(released.length, 1);
    assert.equal(released[0].message, 'New high-priority issue');
    await Complaint.updateOne({ _id: held._id }, { dueAt: new Date(Date.now() - 60000) });
    await require('../src/services/escalation').escalateOverdue();
    assert.ok((await alerts(local)).some(i => i.complaintId === held.id && i.escalation));
    await configure('off');
    assert.equal((await alerts(local)).length, 0);
    await call(route + '/follow', local, 'PUT');
    await call(route, staff, 'PATCH', { status:'Pending' });
    assert.deepEqual((await alerts(local)).map(item => item.message), ['Issue is pending']);
    await Complaint.updateOne({ _id: doc._id }, { status: 'Resolved',
      $push: { updates: { communityEvent: 'Resolved', message: 'private repair details' } } });
    await call(route + '/feedback', resident, 'POST', { action: 'reopen', note: 'private reason' });
    const history = await alerts(outside);
    assert.ok(history.some(i => i.message === 'Issue resolved'));
    assert.ok(history.some(i => i.message === 'Issue reopened'));
    assert.doesNotMatch(JSON.stringify(history), /private/);
    await call(route + '/follow', outside, 'DELETE');
    assert.equal((await alerts(outside)).length, 0);
    await Complaint.updateOne({ _id: doc._id }, { shareTitle: false });
    assert.equal((await alerts(local)).length, 0);
    await call('/complaints/' + different.id, local, 'GET', undefined, 403);
  });

  await t.test('officer jurisdiction controls queues, assignment, alerts and direct access', async () => {
    const id = (await call('/auth/me', staff)).user.id;
    const endpoint = '/complaints/staff/' + id + '/jurisdiction';
    const area = { city: 'Navi Mumbai', area: 'Kharghar', sectors: ['Sec. ०७'] };
    const config = { departmentWide: false, jurisdiction: [area, {city:'Pune', area:'A+B', sectors:[]}] };
    for (const token of [staff, resident]) await call(endpoint, token, 'PATCH', config, 403);
    await call(endpoint, admin, 'PATCH', { departmentWide:false, jurisdiction:[] }, 400);
    await call(endpoint, admin, 'PATCH', { departmentWide:true, jurisdiction:[area] }, 400);
    const fields = {
      title:'Jurisdiction sample', description:'Footpath damaged', citizen:issue.citizen,
      city:'Navi Mumbai', area:'Kharghar', category:'Roads', department:'Roads & Transport',
      priority:'Medium', assignedTo:id, updates:[{message:'Test', by:issue.citizen}],
    };
    const inside = await Complaint.create({...fields, sector:'sector-07'});
    const outside = await Complaint.create({...fields, sector:'Sector 70'});
    const whole = await Complaint.create({...fields, city:'Pune', area:'A+B'});
    await Complaint.create({...fields, city:'Pune', area:'AAB'});
    await Complaint.create({...fields, city:'Pune', sector:'7'});
    await Complaint.create({...fields, sector:'7', manualReviewRequired:true});
    const result = await call(endpoint, admin, 'PATCH', config);
    assert.ok(result.released >= 4);
    assert.deepEqual(result.officer.jurisdiction[0].sectors, ['Sector 7']);
    assert.equal((await Complaint.findById(outside.id)).assignedTo, null);
    const visible = (await call('/complaints?search=Jurisdiction', staff)).complaints;
    assert.deepEqual(visible.map(c => c._id).sort(), [inside.id, whole.id].sort());
    assert.equal((await call('/complaints/stats', staff)).stats.total, 2);
    const alerts = (await call('/notifications', staff)).items.map(i => i.complaintId);
    assert.ok(alerts.includes(inside.id) && !alerts.includes(outside.id));
    const path = '/complaints/' + outside.id;
    await call(path, staff, 'GET', undefined, 403);
    await call(path, staff, 'PATCH', { status:'In Progress' }, 403);
    await call(path, admin, 'PATCH', { assignedTo:id }, 400);
    assert.ok(!(await call(path, admin)).complaint.candidates.some(person => person._id === id));
    await call('/complaints/' + inside.id, staff, 'PATCH', { status:'In Progress' });
    const held = await Complaint.create({...fields, assignedTo:null, sector:'सेक्टर ७', manualReviewRequired:true, department:'Admin Review'});
    const routed = await call('/complaints/' + held.id, admin, 'PATCH', {
      category:'Roads', department:fields.department, manualReviewComplete:true, status:'Pending',
    });
    assert.equal(routed.complaint.assignedTo._id, id);
    await call(endpoint, admin, 'PATCH', {departmentWide:true, jurisdiction:[]});
    await call(path, staff);
  });

  await t.test('routing prefers sector, then area, then department and leaves ties open', async () => {
    const { automaticOwner } = require('../src/services/jurisdiction');
    const department = 'Roads & Transport';
    const officer = { name:'Routing test', role:'staff', department, password:legacy };
    const area = { city:'Navi Mumbai', area:'Kharghar', sectors:[] };
    const sector = { ...area, sectors:['Sector 20'] };
    const local = await User.create({...officer, email:'area@example.test', jurisdiction:[area]});
    const specific = await User.create({...officer, email:'sector@example.test', jurisdiction:[sector]});
    const owner = async number => String(await automaticOwner({...area, sector:number}, department));
    assert.equal(await owner('20'), specific.id);
    assert.equal(await owner('21'), local.id);
    assert.equal(await owner(''), local.id);
    await User.create({...officer, email:'tie@example.test', jurisdiction:[sector]});
    assert.equal(await owner('20'), 'null');
    assert.equal(await automaticOwner(area, departmentFor.Other), null);
  });

  await t.test('repeated failed logins are throttled', async () => {
    const attempt = { email: 'unknown@example.test', password: 'invalid' };
    for (let i = 0; i < 11; i++) await call('/auth/login', null, 'POST', attempt, 401);
    await call('/auth/login', null, 'POST', attempt, 429);
  });
});
