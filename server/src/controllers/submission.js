const Complaint = require('../models/Complaint');
const { automaticOwner } = require('../services/jurisdiction');
const { categories, departmentFor } = require('../complaintOptions');
const { reviewReasons } = require('../services/review');
const { analyzeText } = require('../services/textReview');
const { reviewPhoto } = require('../services/localVision');
const { draftFromPhoto } = require('../services/photoDraft');
const { preparePhoto, discardPhoto } = require('../middleware/upload');
const { coordinates } = require('../services/community');
const { findMatches } = require('../services/nearbyReports');
const { classify, screenImage } = require('../services/classifierClient');
const { deadlineFor } = require('../services/deadlines');
const { publicReport } = require('../services/complaintPolicy');

async function suggestCategory(req, res, next) {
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
}

async function verifyImage(req, res, next) {
  if (!req.file) return res.status(400).json({ message: 'Choose a supported photo first.' });
  try {
    const hash = await preparePhoto(req.file).catch(() => null);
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
    if (req.file?.path) await discardPhoto(req.file);
  }
}

async function create(req, res, next) {
  let saved = false;
  try {
    const { title, description, category: requestedCategory, city, sector, area, address } = req.body;
    // A stale form must never publish a draft the author expected to keep private.
    if (req.body.shareTitle === 'false' || (req.body.hideIdentity === 'true' && !req.user.anonymousMode) ||
        (req.body.expectedAnonymous !== undefined && req.body.expectedAnonymous !== String(req.user.anonymousMode))) {
      return res.status(409).json({ message: 'Privacy settings changed. Sign in again and check your profile before submitting.' });
    }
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
    if (requestedCategory !== 'AI' && !categories.includes(requestedCategory))
      return res.status(400).json({ message: 'Choose a complaint category or let CivicAI choose.' });
    const point = coordinates(req.body.lat, req.body.lng);
    if (point === false) return res.status(400).json({ message: 'Invalid map pin.' });
    const hash = await preparePhoto(req.file).catch(() => null);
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
    const assignedTo = manualReviewRequired ? null :
      await automaticOwner({ city, area, sector }, departmentFor[category]);
    const complaint = await Complaint.create({
      assignedTo,
      point: point || undefined,
      photoHash: hash,
      // Snapshot the account setting so later changes never unmask an earlier report.
      hideIdentity: req.user.anonymousMode,
      anonymousAlias: req.user.anonymousMode ? req.user.anonymousAlias : undefined,
      publicName: !req.user.anonymousMode && req.user.showName ? req.user.name : undefined,
      publicLocality: !req.user.anonymousMode && req.user.showLocality
        ? [req.user.area, req.user.sector].filter(Boolean).join(', ') : undefined,
      shareTitle: true,
      ...deadlineFor(prediction.priority),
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
          communityEvent: manualReviewRequired ? undefined : prediction.priority === 'High' ? 'newHigh' : 'new',
          message: manualReviewRequired
            ? `Report submitted and sent to the Municipal Officer for manual review: ${manualReviewReasons.join('; ')}.`
            : 'Report submitted and added to the department review queue.',
          by: req.user._id,
        },
      ],
    });
    saved = true;
    res.status(201).json({ complaint: publicReport(complaint, req.user) });
  } catch (error) {
    next(error);
  } finally {
    if (!saved && req.file?.path) await discardPhoto(req.file);
  }
}

module.exports = { suggestCategory, verifyImage, create };
