require('dotenv').config();
const { departmentFor } = require('./complaintOptions');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Complaint = require('./models/Complaint');

async function seed() {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/civicai');
  const accounts = [
    { name: 'CivicAI Administrator', email: 'admin@civicai.local', role: 'admin' },
    { name: 'Roads Department', email: 'roads@civicai.local', role: 'staff', department: departmentFor.Roads },
    { name: 'Water Department', email: 'water@civicai.local', role: 'staff', department: departmentFor.Water },
    { name: 'Sanitation Department', email: 'waste@civicai.local', role: 'staff', department: departmentFor.Waste }
  ];
  accounts.push({ name: 'Maya Sharma', email: 'maya@civicai.local', role: 'citizen', city: 'Pune', area: 'Kothrud' });
  const passwords = accounts.map(account => process.env['DEMO_' + account.email.split('@')[0].toUpperCase() + '_PASSWORD']);
  if (new Set(passwords).size !== accounts.length ||
      passwords.some(p => !p || p.trim().length < 16 || Buffer.byteLength(p) > 72))
    throw new Error('Set distinct DEMO_*_PASSWORD values in .env (16 to 72 ASCII characters).');
  const users = {};
  for (const [i, account] of accounts.entries()) {
    let user = await User.findOne({ email: account.email });
    if (!user) {
      user = await User.create({ ...account, password: await bcrypt.hash(passwords[i], 10) });
    } else if (user.role !== account.role) {
      throw new Error('Unexpected role for a demo address. Check local accounts.');
    } else if (await bcrypt.compare('CivicAI123!', user.password)) {
      user.password = await bcrypt.hash(passwords[i], 10);
      await user.save();
    }
    users[account.email] = user;
  }
  const resident = users['maya@civicai.local'];

  const examples = [
    ['Pothole near the community park', 'A deep pothole and crumbling asphalt have formed beside the park entrance. Loose road gravel is scattered around the damaged surface.', 'Roads', 'Kothrud', 'High', 'In Progress'],
    ['Garbage not collected on 12th Main', 'Trash bags, food wrappers, and household garbage have been left at the collection point for three days.', 'Waste', 'Baner', 'Medium', 'Pending'],
    ['Water pipe leaking at the corner', 'A municipal water-supply pipe is leaking beside the bus stop and clean water is escaping onto the road.', 'Water', 'Hadapsar', 'Medium', 'Resolved'],
    ['Streetlight out on the walking path', 'The public street lamp beside the lake walking path has not worked for a week, leaving the path unlit after sunset.', 'Streetlights', 'Aundh', 'Low', 'Pending'],
    ['Drain blocked after rain', 'The stormwater drain is blocked, so rainwater is collecting on the lane and cannot flow away.', 'Drainage', 'Shivajinagar', 'High', 'In Progress'],
    ['Broken bench in the public park', 'A public park bench has a broken seat and loose support; it needs repair.', 'Other', 'Kothrud', 'Low', 'Pending']
  ];
  // Spread new sample submissions over a month. Never redate an existing complaint.
  const agesInDays = [0, 2, 5, 9, 16, 25];
  for (const [index, [title, description, category, area, priority, status]] of examples.entries()) {
    // create() runs the validation hook that generates the unique complaint reference.
    const existing = await Complaint.findOne({ citizen: resident._id, title });
    if (existing) {
      // Recover an earlier partial seed that inserted a record without its reference.
      if (!existing.reference) await existing.save();
      continue;
    }
    const createdAt = new Date();
    createdAt.setDate(createdAt.getDate() - agesInDays[index]);
    await Complaint.create({
      createdAt,
      citizen: resident._id, title, description, category, predictedCategory: category, confidence: 0.78,
      city: 'Pune', area, sector: '', department: departmentFor[category], priority, status,
      updates: [{ createdAt, message: 'Sample complaint loaded for demonstration.', by: users['admin@civicai.local']._id }]
    });
  }
  const demoSectors = new Map([
    ['Pothole near the community park', 'Kothrud'], ['Garbage not collected on 12th Main', 'Baner'],
    ['Water pipe leaking at the corner', 'Hadapsar'], ['Streetlight out on the walking path', 'Aundh'],
    ['Drain blocked after rain', 'Shivajinagar'], ['Broken bench in the public park', 'Kothrud']
  ]);
  for (const [title, sector] of demoSectors) {
    await Complaint.updateMany({ citizen: resident._id, title, $or: [{ city: 'Bengaluru' }, { city: '' }, { city: { $exists: false } }] }, { $set: { city: 'Pune', area: sector, sector: '' } });
  }
  console.log('Demo accounts ready. Custom passwords and complaint progress were preserved.');
  await mongoose.disconnect();
}

seed().catch(error => { console.error(error.name === 'Error' ? error.message : error.name); process.exit(1); });
