const router = require('express').Router();
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { requireAuth, makeToken } = require('../middleware/auth');

// Count outstanding requests as well as failures to limit concurrent bcrypt work.
function throttle(limit) {
  const clients = new Map();
  return (req, res, next) => {
    const now = Date.now();
    for (const [key, entry] of clients) if (entry.until <= now) clients.delete(key);
    const entry = clients.get(req.ip) || { count: 0, until: now + 600000 };
    if (entry.count >= limit || (!clients.has(req.ip) && clients.size >= 4096)) {
      res.set('Retry-After', String(Math.ceil((entry.until - now) / 1000)));
      return res.status(429).json({ message: 'Too many attempts. Try again later.' });
    }
    clients.set(req.ip, entry);
    entry.count++;
    res.once('finish', () => { if (res.statusCode === 200) entry.count--; });
    next();
  };
}
const reserved = email => email.trim().toLowerCase().endsWith('@civicai.local');
function safeUser(user) {
  return { id: user._id, name: user.name, email: user.email, role: user.role, department: user.department, phone: user.phone, city: user.city, area: user.area, sector: user.sector };
}

router.post('/register', throttle(10), async (req, res, next) => {
  try {
    const { name, email, password, city, area, sector } = req.body;
    if (![name, email, password].every(v => typeof v === 'string' && v.trim()) || password.length < 8 ||
        [city, area, sector].some(v => v != null && typeof v !== 'string'))
      return res.status(400).json({ message: 'Enter your name, email, and a password with at least 8 characters.' });
    if (reserved(email) || Buffer.byteLength(password) > 72 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return res.status(400).json({ message: 'Use a personal email and a password of at most 72 bytes.' });
    const exists = await User.findOne({ email: email.toLowerCase().trim() });
    if (exists) return res.status(409).json({ message: 'An account with that email already exists.' });
    const user = await User.create({ name, email, password: await bcrypt.hash(password, 10), city: city || '', area: area || '', sector: sector || '' });
    res.status(201).json({ token: makeToken(user), user: safeUser(user) });
  } catch (error) { next(error); }
});

router.post('/login', throttle(12), async (req, res, next) => {
  try {
    if (typeof req.body.email !== 'string' || typeof req.body.password !== 'string')
      return res.status(401).json({ message: 'The email or password is incorrect.' });
    const user = await User.findOne({ email: req.body.email.toLowerCase().trim() });
    if (user && reserved(user.email) && req.body.password === 'CivicAI123!')
      return res.status(401).json({ message: 'The email or password is incorrect.' });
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
    if (normalizedEmail !== req.user.email && (reserved(normalizedEmail) || reserved(req.user.email)))
      return res.status(400).json({ message: 'Demo addresses are reserved.' });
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
