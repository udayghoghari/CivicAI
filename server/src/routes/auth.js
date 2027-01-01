const router = require('express').Router();
const { randomInt } = require('node:crypto');
const { subscriptionsForSave, datedSubscriptions } = require('../services/subscriptions');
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
  const privacy = user.role === 'citizen'
    ? { areaAlerts: user.areaAlerts, subscriptions: user.subscriptions.map(({ city, area, sectors }) => ({ city, area, sectors })),
        showName: user.showName, showLocality: user.showLocality, anonymousMode: user.anonymousMode, anonymousAlias: user.anonymousAlias }
    : {};
  return { ...(user.role === 'staff' && { jurisdiction: user.jurisdiction }), ...privacy, id: user._id, name: user.name, email: user.email, role: user.role, department: user.department, phone: user.phone, city: user.city, area: user.area, sector: user.sector };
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
      const mode = req.body.areaAlerts ?? req.user.areaAlerts;
      if (!['all', 'urgent', 'off'].includes(mode))
        return res.status(400).json({ message: 'Choose a valid area alert setting.' });
      const restarting = req.user.areaAlerts === 'off' && mode !== 'off';
      req.user.areaAlerts = mode;
      if (req.body.subscriptions !== undefined || restarting) {
        const subscriptions = subscriptionsForSave(req.body.subscriptions === undefined ? req.user.subscriptions : req.body.subscriptions);
        if (!subscriptions) return res.status(400).json({
          message: 'Check each area and list its sectors together without repeating the area.',
        });
        req.user.subscriptions = datedSubscriptions(subscriptions, req.user.subscriptions, restarting);
      }
      if (typeof req.body.anonymousMode === 'boolean') {
        req.user.anonymousMode = req.body.anonymousMode;
        if (req.user.anonymousMode && !req.user.anonymousAlias) {
          req.user.anonymousAlias = 'Anonymous' + randomInt(100000, 1000000);
        }
      }
      // Turning off anonymous mode does not automatically opt back into sharing.
      for (const key of ['showName', 'showLocality']) {
        if (req.user.anonymousMode) req.user[key] = false;
        else if (typeof req.body[key] === 'boolean') req.user[key] = req.body[key];
      }
      req.user.city = String(city || '').trim().slice(0, 100);
      req.user.area = String(area || '').trim().slice(0, 100);
      req.user.sector = String(sector || '').trim().slice(0, 100);
    }
    // The unique index prevents two citizens from receiving the same alias.
    for (let attempt = 0; ; attempt++) {
      try {
        await req.user.save();
        break;
      } catch (error) {
        if (error.code !== 11000 || !error.keyPattern?.anonymousAlias || attempt >= 3) throw error;
        req.user.anonymousAlias = 'Anonymous' + randomInt(100000, 1000000);
      }
    }
    res.json({ user: safeUser(req.user) });
  } catch (error) { next(error); }
});

module.exports = router;
