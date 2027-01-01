const { canWork, candidates, officerScope, parseCoverage } = require('../services/jurisdiction');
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
      .populate('updates.by', 'name')
      .sort({ createdAt: -1 });
    res.json({ complaints: complaints.map(report => publicReport(report, req.user)) });
  } catch (error) {
    next(error);
  }
}

async function mySummary(req, res, next) {
  try {
    const [counts] = await Complaint.aggregate([
      { $match: { citizen: req.user._id } },
      { $group: {
        _id: null,
        submitted: { $sum: 1 },
        resolved: { $sum: { $cond: [{ $eq: ['$status', 'Resolved'] }, 1, 0] } },
      } },
    ]);
    const { submitted = 0, resolved = 0 } = counts || {};
    res.json({ submitted, resolved, open: submitted - resolved });
  } catch (error) {
    next(error);
  }
}

async function staff(_req, res, next) {
  try {
    res.json({ staff: await User.find({ role: 'staff' }).select('name department jurisdiction') });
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
      .populate('citizen', req.user.role === 'admin' ? 'name email phone' : 'name')
      .populate('assignedTo', 'name')
      .populate('updates.by', 'name');
    if (!complaint) return res.status(404).json({ message: 'Complaint not found.' });
    if (req.user.role === 'citizen' && String(complaint.citizen?._id) !== String(req.user._id))
      return res.status(403).json({ message: 'You can only view your own complaints.' });
    if (
      req.user.role === 'staff' &&
      !canWork(req.user, complaint)
    )
      return res.status(403).json({ message: 'This complaint is outside your jurisdiction.' });
    const detail = publicReport(complaint, req.user);
    if (req.user.role === 'admin') detail.candidates = await candidates(complaint);
    res.json({ complaint: detail });
  } catch (error) {
    next(error);
  }
}

async function setJurisdiction(req, res, next) {
  try {
    const jurisdiction = parseCoverage(req.body);
    if (!jurisdiction) return res.status(400).json({ message: 'Choose distinct areas and valid sectors.' });
    const officer = await User.findOneAndUpdate(
      { _id: req.params.id, role: 'staff' }, { $set: { jurisdiction } },
      { new: true, runValidators: true }
    ).select('name department jurisdiction');
    if (!officer) return res.status(404).json({ message: 'Department Officer not found.' });

    // Keep closed history. Release open work without changing priority or deadlines.
    const result = await Complaint.updateMany({
      assignedTo: officer._id, status: { $ne: 'Resolved' }, $nor: [officerScope(officer)],
    }, {
      $set: { assignedTo: null }, $inc: { __v: 1 },
      $push: { updates: { message: 'Assignment removed after a jurisdiction change.', by: req.user._id } },
    });
    res.json({ officer, released: result.modifiedCount });
  } catch (error) {
    next(error);
  }
}

module.exports = { setJurisdiction, list, mySummary, staff, stats, detail };
