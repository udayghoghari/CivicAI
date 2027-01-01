const { followsIssue } = require('../services/subscriptions');
const User = require('../models/User');
const Complaint = require('../models/Complaint');
const { coordinates, communityItem, communityMapItem, addSupport } = require('../services/community');
const { visibleToCommunity, findMatches, shareable, publicFields } = require('../services/nearbyReports');

async function list(req, res, next) {
  try {
    const map = req.query.view === 'map';
    const fields = map ? publicFields + ' point escalatedAt resolvedAt repairReview.checkedAt createdAt' : publicFields;
    const summarize = map ? communityMapItem : communityItem;
    const reports = await Complaint.find(visibleToCommunity).select(fields).sort({ updatedAt: -1 });
    const now = Date.now();
    const items = reports.map(c => summarize(c, req.user._id, now)).filter(Boolean);
    const following = new Set(req.user.following.map(entry => String(entry.report)));
    for (const item of items) {
      item.inMyAreas = followsIssue(req.user.subscriptions, item);
      item.following = following.has(item.id);
    }
    res.json({ reports: items, hasSubscriptions: req.user.subscriptions.length > 0,
      ...(map && { serverTime: now }) });
  } catch (error) {
    next(error);
  }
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

async function support(req, res, next) {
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
}

async function follow(req, res, next) {
  try {
    const report = req.params.id;
    const user = req.user._id;
    const following = req.method === 'PUT';
    if (following) {
      if (!await Complaint.exists({ ...shareable, _id: report, citizen: { $ne: user } }))
        return res.status(409).json({ message: 'Only open community reports from other citizens can be followed.' });
      await User.updateOne({ _id: user, 'following.report': { $ne: report } },
        { $push: { following: { report, since: new Date() } } });
    } else {
      await User.updateOne({ _id: user }, { $pull: { following: { report } } });
    }
    res.json({ following });
  } catch (error) { next(error); }
}

module.exports = { list, nearby, support, follow };
