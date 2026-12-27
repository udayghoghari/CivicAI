const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { requireAuth } = require('../middleware/auth');

function makeToken(user) {
  return jwt.sign({ sub: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });
}
function safeUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role, department: user.department, phone: user.phone, city: user.city, area: user.area, sector: user.sector };
}

router.post('/register', async (req, res, next) => {
  try {
    const { name, email, password, city, area, sector } = req.body;
    if (![name, email, password].every(v => typeof v === 'string' && v.trim()) || password.length < 8 ||
        [city, area, sector].some(v => v != null && typeof v !== 'string'))
      return res.status(400).json({ message: 'Enter your name, email, and a password with at least 8 characters.' });
    const exists = await User.findOne({ email: email.toLowerCase().trim() });
    if (exists) return res.status(409).json({ message: 'An account with that email already exists.' });
    const user = await User.create({ name, email, password: await bcrypt.hash(password, 10), city: city || '', area: area || '', sector: sector || '' });
    res.status(201).json({ token: makeToken(user), user: safeUser(user) });
  } catch (error) { next(error); }
});

router.post('/login', async (req, res, next) => {
  try {
    if (typeof req.body.email !== 'string' || typeof req.body.password !== 'string')
      return res.status(401).json({ message: 'The email or password is incorrect.' });
    const user = await User.findOne({ email: req.body.email.toLowerCase().trim() });
    if (!user || !(await bcrypt.compare(req.body.password || '', user.password)))
      return res.status(401).json({ message: 'The email or password is incorrect.' });
    res.json({ token: makeToken(user), user: safeUser(user) });
  } catch (error) { next(error); }
});

router.get('/me', requireAuth, (req, res) => res.json({ user: safeUser(req.user) }));

router.patch('/profile', requireAuth, async (req, res, next) => {
  try {
    const { name, email, phone, city, area, sector } = req.body;
    if (![name, email].every(v => typeof v === 'string' && v.trim())) return res.status(400).json({ message: 'Name and email are required.' });
    const normalizedEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ email: normalizedEmail, _id: { $ne: req.user._id } });
    if (existing) return res.status(409).json({ message: 'That email address is already used by another account.' });
    req.user.name = name.trim();
    req.user.email = normalizedEmail;
    req.user.phone = String(phone || '').trim().slice(0, 30);
    if (req.user.role === 'citizen') {
      req.user.city = String(city || '').trim().slice(0, 100);
      req.user.area = String(area || '').trim().slice(0, 100);
      req.user.sector = String(sector || '').trim().slice(0, 100);
    }
    await req.user.save();
    res.json({ user: safeUser(req.user) });
  } catch (error) { next(error); }
});

module.exports = router;
