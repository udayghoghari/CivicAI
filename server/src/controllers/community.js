const Complaint = require('../models/Complaint');
const { coordinates, communityItem, addSupport } = require('../services/community');
const { findMatches, shareable, publicFields } = require('../services/nearbyReports');

async function list(req, res, next) {
  try {
    const reports = await Complaint.find(shareable).select(publicFields).sort({ updatedAt: -1 });
    res.json({ reports: reports.map((c) => communityItem(c, req.user._id)) });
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

module.exports = { list, nearby, support };
