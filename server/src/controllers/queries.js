const Complaint = require('../models/Complaint');
const User = require('../models/User');
const { complaintScope } = require('../middleware/auth');
const { publicReport, overdue } = require('../services/complaintPolicy');

async function list(req, res, next) {
  try {
    const query = complaintScope(req.user);
    if (req.user.role === 'admin' && req.query.review === 'required') query.manualReviewRequired = true;
    if (req.query.status === 'Overdue') Object.assign(query, overdue());
    else if (req.query.status && req.query.status !== 'All') query.status = req.query.status;
    if (typeof req.query.search === 'string' && req.query.search.trim()) {
      const literal = req.query.search
        .trim()
        .slice(0, 200)
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      query.$or = ['title', 'area', 'city', 'sector', 'reference'].map((field) => ({
        [field]: { $regex: literal, $options: 'i' },
      }));
    }
    const complaints = await Complaint.find(query)
      .populate('citizen', 'name')
      .populate('assignedTo', 'name')
      .sort({ createdAt: -1 });
    res.json({ complaints: complaints.map(publicReport) });
  } catch (error) {
    next(error);
  }
}

async function staff(_req, res, next) {
  try {
    res.json({ staff: await User.find({ role: 'staff' }).select('name department') });
  } catch (error) {
    next(error);
  }
}

async function stats(req, res, next) {
  try {
    const base = complaintScope(req.user);
    const [
      total,
      pending,
      progress,
      resolved,
      manualReview,
      overdueCount,
      byCategory,
      byCity,
      bySector,
    ] = await Promise.all([
      Complaint.countDocuments(base),
      Complaint.countDocuments({ ...base, status: 'Pending' }),
      Complaint.countDocuments({ ...base, status: 'In Progress' }),
      Complaint.countDocuments({ ...base, status: 'Resolved' }),
      req.user.role === 'admin'
        ? Complaint.countDocuments({ manualReviewRequired: true })
        : Promise.resolve(0),
      Complaint.countDocuments({ ...base, ...overdue() }),
      Complaint.aggregate([
        { $match: base },
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      Complaint.aggregate([
        { $match: base },
        { $group: { _id: { $ifNull: ['$city', ''] }, count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
      Complaint.aggregate([
        { $match: base },
        {
          $group: {
            _id: {
              city: { $ifNull: ['$city', ''] },
              area: '$area',
              sector: { $ifNull: ['$sector', ''] },
            },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
    ]);
    res.json({
      stats: {
        total,
        pending,
        inProgress: progress,
        resolved,
        manualReview,
        overdueCount,
        byCategory,
        byCity,
        bySector,
      },
    });
  } catch (error) {
    next(error);
  }
}

async function detail(req, res, next) {
  try {
    const complaint = await Complaint.findById(req.params.id)
      .populate('citizen', 'name')
      .populate('assignedTo', 'name')
      .populate('updates.by', 'name');
    if (!complaint) return res.status(404).json({ message: 'Complaint not found.' });
    if (req.user.role === 'citizen' && String(complaint.citizen?._id) !== String(req.user._id))
      return res.status(403).json({ message: 'You can only view your own complaints.' });
    if (
      req.user.role === 'staff' &&
      (complaint.manualReviewRequired || complaint.department !== req.user.department)
    )
      return res.status(403).json({ message: 'This complaint belongs to another department.' });
    res.json({ complaint: publicReport(complaint) });
  } catch (error) {
    next(error);
  }
}

module.exports = { list, staff, stats, detail };
