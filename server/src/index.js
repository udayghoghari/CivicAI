require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const mongoose = require('mongoose');
const authRoutes = require('./routes/auth');
const complaintRoutes = require('./routes/complaints');

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Content-Security-Policy': [
      "default-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'",
      "form-action 'self'", "img-src 'self' data: blob: https://tile.openstreetmap.org",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com",
    ].join('; '),
  });
  next();
});
app.use(['/api', '/uploads'], (_req, res, next) => {
  res.set('Cache-Control', 'private, no-store');
  next();
});
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
app.use(express.json({ limit: '1mb' }));
app.use('/uploads', require('./routes/evidence'));
app.get('/api/health', (_req, res) => {
  const ok = mongoose.connection.readyState === 1;
  res.status(ok ? 200 : 503).json({ ok, service: 'CivicAI API' });
});
app.use('/api/auth', authRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/notifications', require('./routes/notifications'));
const clientDist = path.join(__dirname, '../../dist');
app.use(express.static(clientDist));
app.get(/^(?!\/api\/|\/uploads\/).*/, (req, res, next) => {
  if (req.method !== 'GET' || !req.accepts('html')) return next();
  res.sendFile(path.join(clientDist, 'index.html'), error => { if (error) next(); });
});
app.use((error, _req, res, _next) => {
  if (error.name === 'MulterError') return res.status(400).json({ message: error.code === 'LIMIT_FILE_SIZE' ? 'Images must be 10 MB or smaller.' : 'The image could not be uploaded.' });
  if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large')
    return res.status(error.status).json({ message: 'Could not complete your request.' });
  if (error.code === 11000) return res.status(409).json({ message: 'That record already exists.' });
  console.error('Request failed:', error.name);
  res.status(500).json({ message: 'Something went wrong. Please try again.' });
});

module.exports = app;
if (require.main === module) {
  const port = Number(process.env.PORT || 5000);
  const lan = process.argv.includes('--lan');
  const host = lan ? '0.0.0.0' : process.env.HOST || '127.0.0.1';
  mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/civicai')
    .then(async () => {
      require('./services/escalation').startEscalations();
      if (!lan) return;
      try {
        await require('./services/startOllama').ensureOllama();
      } catch (error) {
        console.warn('Ollama unavailable:', error.message, 'CivicAI will use local fallback and Municipal Officer review.');
      }
    })
    .then(() => app.listen(port, host, () => console.log(`CivicAI API listening on http://${host}:${port}`))
      .on('error', error => {
        console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Check whether CivicAI is already running.` : error.message);
        process.exit(1);
      }))
    .catch(error => { console.error('MongoDB connection failed:', error.name); process.exit(1); });
}
