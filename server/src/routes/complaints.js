const {
  coordinates,
  photoHash,
  matchReport,
  communityItem,
  addSupport,
} = require('../services/community');
const { reviewReasons } = require('../services/review');
const { fallbackCategory } = require('../services/textCategory');
const { analyzeText } = require('../services/textReview');
const router = require('express').Router();
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const Complaint = require('../models/Complaint');
const User = require('../models/User');
const { reviewPhoto } = require('../services/localVision');
const { draftFromPhoto } = require('../services/photoDraft');
const { compareRepair } = require('../services/repairReview');
const { requireAuth, allow } = require('../middleware/auth');

const uploadDir = path.join(__dirname, '../../uploads');
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, cb) =>
      cb(
        null,
        `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${{ 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[file.mimetype]}`
      ),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) =>
    cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});

const departmentFor = {
  Roads: 'Roads & Transport',
  Waste: 'Sanitation',
  Water: 'Water Supply',
  Drainage: 'Drainage',
  Streetlights: 'Electrical Services',
  Other: 'General Services',
};
// Keep the optional text and photo-origin checks on this laptop as well.
function localML() {
  const url = new URL(process.env.ML_SERVICE_URL || 'http://127.0.0.1:8000');
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    throw new Error('Only local ML services are supported');
  return url.origin;
}
async function classify(text) {
  try {
    const response = await fetch(`${localML()}/predict`, {
      redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal: AbortSignal.timeout(1800),
    });
    if (response.ok) {
      const result = await response.json();
      if (
        typeof result.category === 'string' &&
        Object.hasOwn(departmentFor, result.category) &&
        Number.isFinite(result.confidence) &&
        result.confidence >= 0 &&
        result.confidence <= 1
      )
        return result;
    }
  } catch (_) {
    /* Keep complaint intake available if the optional ML service is offline. */
  }
  return fallbackCategory(text);
}
async function screenImage(file) {
  try {
    const response = await fetch(`${localML()}/verify-image`, {
      redirect: 'error',
      method: 'POST',
      headers: { 'Content-Type': file.mimetype },
      body: await fs.promises.readFile(file.path),
      signal: AbortSignal.timeout(180000),
    });
    if (!response.ok) throw new Error('Local image screening service is unavailable.');
    const result = await response.json();
    const score = result.aiGeneratedScore;
    if (!Number.isFinite(score)) throw new Error('The image screening model returned no score.');
    return {
      status: score >= 0.55 ? 'suspected_ai' : score <= 0.45 ? 'no_strong_ai_signal' : 'uncertain',
      aiGeneratedScore: Math.max(0, Math.min(1, score)),
      model: result.model || '',
      checkedAt: new Date(),
      note: 'Automated screening only. This score is not proof of image origin; staff must review the photo and report.',
    };
  } catch (_) {
    return {
      status: 'not_checked',
      aiGeneratedScore: null,
      model: '',
      checkedAt: null,
      note: 'Local image screening was unavailable. Staff review is required.',
    };
  }
}

router.use(requireAuth);
router.param('id', (_req, res, next, id) => {
  if (!User.db.base.isObjectIdOrHexString(id))
    return res.status(400).json({ message: 'Complaint not found.' });
  next();
});

// Expose support totals without disclosing which residents voted.
function publicReport(report) {
  const { supporters, photoHash: _hash, ...fields } = report.toObject();
  return { ...fields, supportCount: supporters?.length || 0 };
}

const overdue = () => ({ status: { $ne: 'Resolved' }, dueAt: { $lte: new Date() } });
function targetDate() {
  const days = Number(process.env.CIVICAI_TARGET_DAYS);
  return new Date(
    Date.now() + (Number.isInteger(days) && days > 0 && days <= 365 ? days : 7) * 86400000
  );
}
const shareable = { shareTitle: true, manualReviewRequired: { $ne: true }, status: { $ne: 'Resolved' } };
const publicFields = 'title category city area sector priority status citizen supporters';

router.get('/community', allow('citizen'), async (req, res, next) => {
  try {
    const reports = await Complaint.find(shareable).select(publicFields).sort({ updatedAt: -1 });
    res.json({ reports: reports.map((c) => communityItem(c, req.user._id)) });
  } catch (error) {
    next(error);
  }
});

async function findMatches(draft, userId) {
  const candidates = await Complaint.find({
    ...shareable,
    city: draft.city.trim(),
    area: draft.area.trim(),
    category: draft.category,
  })
    .collation({ locale: 'en', strength: 2 })
    .sort({ createdAt: -1 })
    .select(publicFields + ' point +photoHash');
  return candidates
    .map(c => {
      const match = matchReport(draft, c);
      return match && { ...communityItem(c, userId), ...match };
    })
    .filter(Boolean)
    .sort((a, b) => b.rank - a.rank || b.count - a.count)
    .slice(0, 5);
}

async function nearby(req, res, next) {
  try {
    const {
      city,
      area,
      sector = '',
      category,
      title = '',
      description = '',
      address = '',
      lat,
      lng,
      hash = '',
    } = req.method === 'GET' ? req.query : req.body;
    const point = coordinates(lat, lng);
    if (
      point === false ||
      ![city, area, sector, category, title, hash, description, address].every((v) => typeof v === 'string') ||
      description.length > 3000 || address.length > 500 ||
      !city ||
      !area ||
      title.length > 120 ||
      (hash && !/^[01]{64}$/.test(hash))
    )
      return res.json({ reports: [] });
    const draft = { city, area, category, sector: sector.trim(), title, description, address, point, hash };
    const reports = await findMatches(draft, req.user._id);
    res.json({ reports });
  } catch (error) {
    next(error);
  }
}
router.get('/nearby', allow('citizen'), nearby);
router.post('/nearby', allow('citizen'), nearby);

router.post('/:id/support', allow('citizen'), async (req, res, next) => {
  try {
    const voter = req.user._id;
    const report = await Complaint.findOneAndUpdate(
      { ...shareable, _id: req.params.id, citizen: { $ne: voter }, supporters: { $ne: voter } },
      addSupport(voter),
      { new: true }
    ).select('supporters priority');
    if (!report)
      return res.status(409).json({ message: 'This report is no longer available for support.' });
    res.json({ count: report.supporters.length, priority: report.priority });
  } catch (error) {
    next(error);
  }
});
async function feedback(req, res) {
  const { action, note } = req.body;
  const reason = typeof note === 'string' ? note.trim().slice(0, 500) : '';
  if (!['confirm', 'reopen'].includes(action) || (action === 'reopen' && !reason))
    return res.status(400).json({ message: 'Describe what still needs fixing.' });
  const reopening = action === 'reopen';
  const message = (reopening ? 'Citizen reopened the report. ' : 'Citizen confirmed the fix. ') + reason;
  const report = await Complaint.findOneAndUpdate(
    {
      _id: req.params.id,
      citizen: req.user._id,
      status: 'Resolved',
      confirmedAt: null,
      manualReviewRequired: { $ne: true },
      ...(!reopening && { resolutionPhoto: { $exists: true, $nin: [null, ''] } }),
    },
    {
      $set: reopening ? { status: 'In Progress', dueAt: targetDate(), escalatedAt: null } : { confirmedAt: new Date() },
      $inc: { __v: 1 },
      $push: { updates: { message, by: req.user._id } },
    }
  );
  if (!report) return res.status(409).json({ message: 'This report is no longer awaiting feedback.' });
  res.json({ ok: true });
}
router.post('/:id/feedback', allow('citizen'), (req, res, next) => feedback(req, res).catch(next));

router.post('/suggest-category', allow('citizen'), async (req, res, next) => {
  const { title = '', description = '' } = req.body || {};
  if (
    typeof title !== 'string' ||
    typeof description !== 'string' ||
    title.length > 120 ||
    description.length > 3000
  )
    return res.status(400).json({ message: 'Add a little more detail to get a suggestion.' });
  const text = `${title}. ${description}`.trim();
  if (!/\p{L}/u.test(text) || text.replace(/[^\p{L}\p{M}]/gu, '').length < 3)
    return res.status(400).json({ message: 'Add a little more detail to get a suggestion.' });
  try {
    const controller = new AbortController();
    res.once('close', () => controller.abort());
    const prediction = await analyzeText(title.trim(), description.trim(), classify, controller.signal);
    if (!res.destroyed)
      res.json({
        ...prediction,
        reviewRequired: prediction.ambiguous || prediction.category === 'Other',
      });
  } catch (error) {
    next(error);
  }
});

router.post('/verify-image', allow('citizen'), upload.single('image'), async (req, res, next) => {
  if (!req.file) return res.status(400).json({ message: 'Choose a supported photo first.' });
  try {
    const hash = await photoHash(req.file.path).catch(() => null);
    if (hash === null) return res.status(400).json({ message: 'Choose a supported photo first.' });
    const [imageVerification, imageCategory] = await Promise.all([
      screenImage(req.file),
      reviewPhoto(req.file.path, req.body.language),
    ]);
    const draft = await draftFromPhoto(imageCategory, req.body.language);
    res.json({ imageVerification, imageCategory, hash, draft });
  } catch (error) {
    next(error);
  } finally {
    await fs.promises.unlink(req.file.path).catch(() => {});
  }
});

router.post('/', allow('citizen'), upload.single('image'), async (req, res, next) => {
  let saved = false;
  try {
    const { title, description, category: requestedCategory, city, sector, area, address } = req.body;
    if (
      ![title, description, city, area].every((value) => typeof value === 'string' && value.trim()) ||
      title.length > 120 ||
      description.length > 3000 ||
      [sector, address].some((v) => v != null && typeof v !== 'string')
    )
      return res
        .status(400)
        .json({ message: 'Add a title, description, city, and area for the issue.' });
    if (city.trim() === 'Navi Mumbai' && area.trim() === 'Kharghar' && !sector?.trim())
      return res.status(400).json({ message: 'Choose a sector' });
    if (!req.file) return res.status(400).json({ message: 'Attach a photo to submit this report.' });
    const categories = ['Roads', 'Waste', 'Water', 'Drainage', 'Streetlights', 'Other'];
    if (requestedCategory !== 'AI' && !categories.includes(requestedCategory))
      return res.status(400).json({ message: 'Choose a complaint category or let CivicAI choose.' });
    const point = coordinates(req.body.lat, req.body.lng);
    if (point === false) return res.status(400).json({ message: 'Invalid map pin.' });
    const hash = await photoHash(req.file.path).catch(() => null);
    if (hash === null) return res.status(400).json({ message: 'Choose a supported photo first.' });
    const [prediction, imageVerification, imageCategory] = await Promise.all([
      analyzeText(title.trim(), description.trim(), classify),
      screenImage(req.file),
      reviewPhoto(req.file.path, req.body.language),
    ]);
    const predictedCategory = categories.includes(prediction.category) ? prediction.category : 'Other';
    const category = requestedCategory === 'AI' ? predictedCategory : requestedCategory;
    const textConfidence = Number.isFinite(prediction.confidence) ? prediction.confidence : 0;
    const manualReviewReasons = reviewReasons(category, prediction, imageCategory, imageVerification);
    const manualReviewRequired = req.body.requestManualReview === 'true';
    if (manualReviewReasons.length && !manualReviewRequired) {
      return res.status(409).json({
        code: 'REVIEW_CHOICE_REQUIRED',
        message: 'Edit your report or request manual review.',
        reasons: manualReviewReasons,
        prediction,
        imageCategory,
        imageVerification,
      });
    }
    // Honour the request even if the repeated checks now agree.
    if (manualReviewRequired) manualReviewReasons.unshift('Citizen requested manual review');
    const matches = await findMatches({
      city, area, category, sector: sector?.trim(), title, description, address, point, hash,
    }, req.user._id);
    const duplicate = matches.find(match => match.strong);
    if (duplicate && req.body.separateFrom !== duplicate.id) {
      return res.status(409).json({
        code: 'POSSIBLE_DUPLICATE', report: duplicate,
        message: 'A similar issue is already open.',
      });
    }
    const complaint = await Complaint.create({
      point: point || undefined,
      photoHash: hash,
      shareTitle: req.body.shareTitle === 'true',
      dueAt: targetDate(),
      citizen: req.user._id,
      title,
      description,
      category,
      predictedCategory,
      confidence: textConfidence,
      city: city.trim(),
      sector: sector?.trim() || '',
      area: area.trim(),
      address: address || '',
      imageVerification,
      imageCategory,
      imageUrl: req.file ? `/uploads/${req.file.filename}` : '',
      priority: prediction.priority,
      textReview: prediction.textReview,
      department: manualReviewRequired ? 'Admin Review' : departmentFor[category],
      manualReviewRequired,
      manualReviewReason: manualReviewReasons.join('. '),
      updates: [
        {
          message: manualReviewRequired
            ? `Report submitted and sent to admin for manual review: ${manualReviewReasons.join('; ')}.`
            : 'Report submitted and added to the department review queue.',
          by: req.user._id,
        },
      ],
    });
    saved = true;
    res.status(201).json({ complaint: publicReport(complaint) });
  } catch (error) {
    next(error);
  } finally {
    if (!saved && req.file) await fs.promises.unlink(req.file.path).catch(() => {});
  }
});

router.get('/', async (req, res, next) => {
  try {
    const query =
      req.user.role === 'citizen'
        ? { citizen: req.user._id }
        : req.user.role === 'staff'
          ? { department: req.user.department, manualReviewRequired: { $ne: true } }
          : {};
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
      .populate('citizen', 'name email')
      .populate('assignedTo', 'name')
      .sort({ createdAt: -1 });
    res.json({ complaints: complaints.map(publicReport) });
  } catch (error) {
    next(error);
  }
});

router.get('/staff', allow('admin'), async (_req, res, next) => {
  try {
    res.json({ staff: await User.find({ role: 'staff' }).select('name email department') });
  } catch (error) {
    next(error);
  }
});

router.get('/stats', allow('admin', 'staff'), async (req, res, next) => {
  try {
    const base =
      req.user.role === 'staff'
        ? { department: req.user.department, manualReviewRequired: { $ne: true } }
        : {};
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
});

router.patch('/:id', allow('admin', 'staff'), upload.single('proof'), async (req, res, next) => {
  let saved = false;
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ message: 'Complaint not found.' });
    if (
      req.user.role === 'staff' &&
      (complaint.manualReviewRequired || complaint.department !== req.user.department)
    )
      return res.status(403).json({ message: 'This complaint belongs to another department.' });
    const { status, priority, department, assignedTo, category, message, manualReviewComplete } =
      req.body;
    const changes = [];
    const invalid = (message) => res.status(400).json({ message });
    if (complaint.confirmedAt) return invalid('The resident has confirmed this repair.');
    if (
      complaint.manualReviewRequired &&
      (String(manualReviewComplete) !== 'true' ||
        !Object.keys(departmentFor).includes(category) ||
        !Object.values(departmentFor).includes(department) ||
        status !== 'Pending')
    )
      return invalid('Confirm a category and department before routing this pending report.');
    if (req.user.role === 'admin') {
      if (department && !Object.values(departmentFor).includes(department))
        return invalid('Choose a valid department.');
      if (category && !Object.keys(departmentFor).includes(category))
        return invalid('Choose a valid category.');
      if (department && department !== complaint.department) complaint.assignedTo = null;
      if (
        assignedTo &&
        (!User.db.base.isValidObjectId(assignedTo) ||
          !(await User.exists({
            _id: assignedTo,
            role: 'staff',
            department: department || complaint.department,
          })))
      )
        return invalid('Select a staff member from the chosen department.');
      if (assignedTo !== undefined) {
        if (String(complaint.assignedTo || '') !== assignedTo)
          changes.push(assignedTo ? 'Staff member assigned.' : 'Staff assignment removed.');
        complaint.assignedTo = assignedTo || null;
      }
      if (complaint.manualReviewRequired) {
        complaint.manualReviewRequired = false;
        changes.push('Admin completed manual review.');
      }
      if (category && category !== complaint.category)
        changes.push('Category changed to ' + category + '.');
      if (department && department !== complaint.department)
        changes.push('Assigned to ' + department + '.');
      if (priority && !['Low', 'Medium', 'High'].includes(priority))
        return invalid('Choose a valid priority.');
      if (priority && priority !== complaint.priority)
        changes.push('Priority changed to ' + priority + '.');
      complaint.category = category || complaint.category;
      complaint.department = department || complaint.department;
      complaint.priority = priority || complaint.priority;
    }
    if (status && !['Pending', 'In Progress', 'Resolved'].includes(status))
      return invalid('Choose a valid status.');
    if (status === 'Resolved' && (complaint.status !== status || !complaint.resolutionPhoto)) {
      if (!req.file) return invalid('Attach an after-photo to mark the issue resolved.');
      const afterHash = await photoHash(req.file.path).catch(() => null);
      if (afterHash === null) return invalid('Choose a supported photo first.');
      const storedPhoto = (url) => /^\/uploads\/[\w.-]+\.(png|jpe?g|webp)$/i.test(url)
        ? path.join(uploadDir, path.basename(url))
        : null;
      const comparison = await compareRepair(
        storedPhoto(complaint.imageUrl), req.file.path, complaint.category,
        storedPhoto(complaint.resolutionPhoto)
      );
      if (comparison.result === 'reused_repair')
        return invalid('This is the previous repair photo. Take a new one.');
      if (comparison.result === 'duplicate')
        return invalid('This matches the original photo. Take a new photo of the repair.');
      const needsCheck = comparison.result !== 'fixed';
      const note = typeof message === 'string' ? message.trim() : '';
      if (needsCheck && (!note || req.body.acknowledgeRepair !== comparison.result)) {
        return res.status(409).json({
          code: 'REPAIR_CHECK_REQUIRED',
          result: comparison.result,
          message: 'Check the repair photo and explain what you verified.',
        });
      }
      complaint.repairReview = {
        ...comparison,
        checkedAt: new Date(),
        staffNote: needsCheck ? note : undefined,
      };
      complaint.resolutionPhoto = '/uploads/' + req.file.filename;
      changes.push('Repair photo submitted for citizen confirmation.');
    } else if (req.file) return invalid('Attach proof when marking a report resolved.');
    if (status && status !== complaint.status) {
      if (complaint.status === 'Resolved') {
        complaint.dueAt = targetDate();
        complaint.escalatedAt = null;
      }
      complaint.status = status;
      changes.push('Status set to ' + status + '.');
    }
    if (message?.trim()) changes.push(message.trim());
    complaint.updates.push({ message: changes.join(' ') || 'Complaint reviewed.', by: req.user._id });
    await complaint.save();
    saved = true;
    await complaint.populate('citizen', 'name email');
    await complaint.populate('assignedTo', 'name');
    res.json({ complaint: publicReport(complaint) });
  } catch (error) {
    if (error.name === 'VersionError')
      return res.status(409).json({ message: 'Report changed. Refresh and try again.' });
    next(error);
  } finally {
    if (!saved && req.file) await fs.promises.unlink(req.file.path).catch(() => {});
  }
});

router.get('/:id', async (req, res, next) => {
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
});

module.exports = router;
