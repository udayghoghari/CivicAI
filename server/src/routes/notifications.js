const router = require('express').Router();
const { communityAlerts } = require('../services/communityAlerts');
const Complaint = require('../models/Complaint');
const User = require('../models/User');
const { isEscalation } = require('../services/escalation');
const { requireAuth, complaintScope } = require('../middleware/auth');

// Use the existing activity log, so changes and alerts are saved together.
// Recheck current access on every request, including after reassignment.
async function recent(user) {
  const scope = complaintScope(user);
  const personal = Complaint.aggregate([
    { $match: scope },
    { $project: { title: 1, reference: 1, updates: 1 } },
    { $unwind: '$updates' },
    { $match: { 'updates._id': { $exists: true }, 'updates.by': { $ne: user._id } } },
    { $sort: { 'updates.createdAt': -1, 'updates._id': -1 } },
    { $limit: 30 },
    { $project: {
      _id: 0, id: '$updates._id', complaintId: '$_id', reference: 1, title: 1,
      message: '$updates.message', createdAt: '$updates.createdAt', by: '$updates.by',
    } },
  ]);
  const [own, community] = await Promise.all([personal, communityAlerts(user)]);
  return own.concat(community).sort((a, b) =>
    b.createdAt - a.createdAt || String(b.id).localeCompare(String(a.id))
  ).slice(0, 30);
}

router.use(requireAuth);
router.get('/', async (req, res, next) => {
  try {
    const [items, account] = await Promise.all([
      recent(req.user), User.findById(req.user._id).select('readUpdates').lean(),
    ]);
    const read = new Set((account.readUpdates || []).map(String));
    res.json({ items: items.map(({ by, ...item }) => ({
      ...item, escalation: item.escalation ?? isEscalation({ by, message: item.message }), read: read.has(String(item.id)),
    })) });
  } catch (error) { next(error); }
});

router.post('/read', async (req, res, next) => {
  try {
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || ids.length > 30 || !ids.every(id => typeof id === 'string'))
      return res.status(400).json({ message: 'Invalid notification list.' });
    const visible = await recent(req.user);
    const marked = visible.filter(item => ids.includes(String(item.id))).map(item => item.id);
    await User.updateOne({ _id: req.user._id }, { $addToSet: { readUpdates: { $each: marked } } });
    res.json({ marked });
  } catch (error) { next(error); }
});

module.exports = router;
