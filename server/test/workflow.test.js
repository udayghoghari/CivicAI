const { test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const path = require('node:path');
const fs = require('node:fs/promises');
const mongoose = require('mongoose');
const sharp = require('sharp');
for (const key of ['ADMIN','MAYA','ROADS','WASTE','WATER']) process.env['DEMO_' + key + '_PASSWORD'] = require('node:crypto').randomBytes(18).toString('hex');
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
  const custom = await bcrypt.hash(randomBytes(18).toString('hex'), 10);
  await User.updateOne({ email: 'waste@civicai.local' }, { password: custom });
  const { categories, departmentFor } = require('../src/complaintOptions');
  assert.deepEqual(Complaint.schema.path('category').enumValues, categories);
  const examples = await Complaint.find().select('category department');
  assert.deepEqual(examples.map(c => c.category).sort(), [...categories].sort());
  for (const example of examples) assert.equal(example.department, departmentFor[example.category]);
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
    email: name + '@civicai.local', password: process.env['DEMO_' + name.toUpperCase() + '_PASSWORD']
  })).token;
  const [resident, staff, admin, water] = await Promise.all(['maya','roads','admin','water'].map(login));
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
  await call(vote, supporters[0], 'POST', undefined, 409);
  await Promise.all(supporters.slice(1).map(token => call(vote, token, 'POST')));
  const updated = (await call('/complaints/' + issue.id, staff)).complaint;
  assert.equal(updated.supportCount, 3);
  assert.equal(updated.priority, 'High');
  assert.ok(!('supporters' in updated));

  await t.test('category correction and explicit admin review are separate choices', async sub => {
    const originalFetch = global.fetch;
    let photoCategory = 'Roads';
    let subject = 'public_scene';
    let comparison = { site: 'different', change: 'fixed' };
    sub.mock.method(global, 'fetch', async (url, options) => {
      if (url.startsWith(api + '/')) return originalFetch(url, options);
      if (url.endsWith('/predict')) return Response.json({ category: 'Roads', confidence: .95 });
      if (url.endsWith('/verify-image')) return Response.json({ aiGeneratedScore: .1 });
      const { model, messages } = JSON.parse(options.body);
      const output = messages[1].images?.length === 2 ? comparison : messages[1].images
        ? { subject, defect: photoCategory === 'Roads' ? 'damaged_road_or_pavement' : 'discarded_garbage', evidence: 'clear', scene: 'Test street scene' }
        : JSON.parse(options.body).format.properties.description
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
    await call(repairRoute + '/feedback', resident, 'POST', { action:'reopen', note:'Still broken' });
    comparison = { site: 'same', change: 'fixed' };
    after.delete('message');
    after.delete('acknowledgeRepair');
    await call(repairRoute, staff, 'PATCH', after, 400);
    const fresh = await sharp({create:{ width:12, height:12, channels:3, background:'red' }}).png().toBuffer();
    after.set('proof', new Blob([fresh], {type:'image/png'}), 'new.png');
    const repaired = await call(repairRoute, staff, 'PATCH', after);
    assert.equal(repaired.complaint.repairReview.result, 'fixed');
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
    shared.set('shareTitle', 'true');
    shared.set('title', 'Pothole near school');
    shared.set('sector', 'Sector 16');
    shared.set('lat', '19.04');
    shared.set('lng', '73.07');
    photoCategory = 'Roads';
    const original = (await call('/complaints', resident, 'POST', shared, 201)).complaint;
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
    }
    await Complaint.updateOne({_id:original._id},{status:'Pending'});
    shared.set('separateFrom', original._id);
    await call('/complaints', supporters[1], 'POST', shared, 201);
    assert.equal(await Complaint.countDocuments(), before + 4);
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
    await escalateOverdue(reopened.dueAt);
    assert.equal((await alerts(resident, late)).filter(item => !item.read).length, 1);
  });
  await t.test('repeated failed logins are throttled', async () => {
    const attempt = { email: 'unknown@example.test', password: 'invalid' };
    for (let i = 0; i < 11; i++) await call('/auth/login', null, 'POST', attempt, 401);
    await call('/auth/login', null, 'POST', attempt, 429);
  });
});
