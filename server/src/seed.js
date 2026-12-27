require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const User = require('./models/User');
const Complaint = require('./models/Complaint');

async function seed() {
  const demoPassword = process.env.CIVICAI_DEMO_PASSWORD;
  if (!demoPassword || demoPassword.length < 12) {
    throw new Error('Set CIVICAI_DEMO_PASSWORD in your local .env (12 or more characters).');
  }
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/civicai');
  const accounts = [
    { name: 'CivicAI Administrator', email: 'admin@civicai.local', password: demoPassword, role: 'admin' },
    { name: 'Roads Department', email: 'roads@civicai.local', password: demoPassword, role: 'staff', department: 'Roads & Transport' },
    { name: 'Water Department', email: 'water@civicai.local', password: demoPassword, role: 'staff', department: 'Water Supply' },
    { name: 'Sanitation Department', email: 'waste@civicai.local', password: demoPassword, role: 'staff', department: 'Sanitation' }
  ];
  const users = {};
  for (const account of accounts) {
    users[account.email] = await User.findOne({ email: account.email }) ||
      await User.create({ ...account, password: await bcrypt.hash(account.password, 10) });
  }
  const resident = await User.findOne({ email: 'maya@civicai.local' }) || await User.create({
    name: 'Maya Sharma', email: 'maya@civicai.local', password: await bcrypt.hash(demoPassword, 10), role: 'citizen', city: 'Pune', area: 'Kothrud'
  });

  const examples = [
    ['Pothole near the community park', 'A deep pothole and crumbling asphalt have formed beside the park entrance. Loose road gravel is scattered around the damaged surface.', 'Roads', 'Kothrud', 'High', 'In Progress', 'Roads & Transport'],
    ['Garbage not collected on 12th Main', 'Trash bags, food wrappers, and household garbage have been left at the collection point for three days.', 'Waste', 'Baner', 'Medium', 'Pending', 'Sanitation'],
    ['Water pipe leaking at the corner', 'A municipal water-supply pipe is leaking beside the bus stop and clean water is escaping onto the road.', 'Water', 'Hadapsar', 'Medium', 'Resolved', 'Water Supply'],
    ['Streetlight out on the walking path', 'The public street lamp beside the lake walking path has not worked for a week, leaving the path unlit after sunset.', 'Streetlights', 'Aundh', 'Low', 'Pending', 'Electrical Services'],
    ['Drain blocked after rain', 'The stormwater drain is blocked, so rainwater is collecting on the lane and cannot flow away.', 'Drainage', 'Shivajinagar', 'High', 'In Progress', 'Drainage'],
    ['Broken bench in the public park', 'A public park bench has a broken seat and loose support; it needs repair.', 'Other', 'Kothrud', 'Low', 'Pending', 'General Services']
  ];
  for (const [title, description, category, area, priority, status, department] of examples) {
    // create() runs the validation hook that generates the unique complaint reference.
    const existing = await Complaint.findOne({ citizen: resident._id, title });
    if (existing) {
      // Recover an earlier partial seed that inserted a record without its reference.
      if (!existing.reference) await existing.save();
      continue;
    }
    await Complaint.create({
      citizen: resident._id, title, description, category, predictedCategory: category, confidence: 0.78,
      city: 'Pune', area, sector: '', department, priority, status,
      updates: [{ message: 'Sample complaint loaded for demonstration.', by: users['admin@civicai.local']._id }]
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
  console.log('Demo accounts ready. Existing passwords and complaint progress were preserved.');
  await mongoose.disconnect();
}

seed().catch(error => { console.error(error); process.exit(1); });
