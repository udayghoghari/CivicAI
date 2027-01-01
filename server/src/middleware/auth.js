const { officerScope } = require('../services/jurisdiction');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const secret = process.env.JWT_SECRET;
if (!secret || secret.trim().length < 32 || secret.startsWith('replace-'))
  throw new Error('Configure a private random JWT_SECRET of at least 32 characters in .env.');

function makeToken(user) {
  return jwt.sign({ sub: String(user._id) }, secret, {
    algorithm: 'HS256', expiresIn: '8h', issuer: 'civicai',
  });
}

function complaintScope(user) {
  if (user.role === 'admin') return {};
  if (user.role === 'staff') return officerScope(user);
  return { citizen: user._id };
}

async function requireAuth(req, res, next) {
  try {
    const token = req.headers.authorization?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) return res.status(401).json({ message: 'Please sign in to continue.' });
    const payload = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: 'civicai', maxAge: '8h' });
    const user = await User.findById(payload.sub).select('-password');
    if (!user) return res.status(401).json({ message: 'Your account could not be found.' });
    req.user = user;
    next();
  } catch (error) {
    res.status(401).json({ message: 'Your session has expired. Please sign in again.' });
  }
}

const allow = (...roles) => (req, res, next) => roles.includes(req.user.role)
  ? next() : res.status(403).json({ message: 'You do not have access to this action.' });

module.exports = { requireAuth, allow, makeToken, complaintScope };
