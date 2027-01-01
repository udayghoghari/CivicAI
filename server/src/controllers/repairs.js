const { canWork, automaticOwner } = require('../services/jurisdiction');
const Complaint = require('../models/Complaint');
const User = require('../models/User');
const path = require('path');
const { compareRepair } = require('../services/repairReview');
const { categories, departments } = require('../complaintOptions');
const { preparePhoto, discardPhoto, uploadDir } = require('../middleware/upload');
const { deadlineFor } = require('../services/deadlines');
const { publicReport } = require('../services/complaintPolicy');

async function ownerOnReopen(report) {
  const owner = report.assignedTo && await User.findOne({ _id: report.assignedTo, role: 'staff' });
  return owner && canWork(owner, report) ? owner._id : automaticOwner(report, report.department);
}

async function feedback(req, res) {
  const { action, note } = req.body;
  const reason = typeof note === 'string' ? note.trim().slice(0, 500) : '';
  if (!['confirm', 'reopen'].includes(action) || (action === 'reopen' && !reason))
    return res.status(400).json({ message: 'Describe what still needs fixing.' });
  const reopening = action === 'reopen';
  const message = (reopening ? 'Citizen reopened the report. ' : 'Citizen confirmed the fix. ') + reason;
  const previous = reopening && await Complaint.findOne({
    _id: req.params.id, citizen: req.user._id, status: 'Resolved',
  }).select('priority __v department city area sector assignedTo');
  if (reopening && !previous) return res.status(409).json({ message: 'This report is no longer awaiting feedback.' });
  const report = await Complaint.findOneAndUpdate(
    {
      _id: req.params.id,
      citizen: req.user._id,
      status: 'Resolved',
      confirmedAt: null,
      ...(reopening && { __v: previous.__v }),
      manualReviewRequired: { $ne: true },
      ...(!reopening && { resolutionPhoto: { $exists: true, $nin: [null, ''] } }),
    },
    {
      $set: reopening ? { status: 'In Progress', assignedTo: await ownerOnReopen(previous), ...deadlineFor(previous.priority), resolvedAt: null } : { confirmedAt: new Date() },
      $inc: { __v: 1 },
      $push: { updates: { message, by: req.user._id, communityEvent: reopening ? 'reopened' : undefined } },
    }
  );
  if (!report) return res.status(409).json({ message: 'This report is no longer awaiting feedback.' });
  res.json({ ok: true });
}

async function update(req, res, next) {
  let saved = false;
  try {
    const complaint = await Complaint.findById(req.params.id);
    if (!complaint) return res.status(404).json({ message: 'Complaint not found.' });
    if (
      req.user.role === 'staff' &&
      !canWork(req.user, complaint)
    )
      return res.status(403).json({ message: 'This complaint is outside your jurisdiction.' });
    const { status, priority, department, assignedTo, category, message, manualReviewComplete } =
      req.body;
    const wasHeld = complaint.manualReviewRequired;
    const previousStatus = complaint.status;
    const previousPriority = complaint.priority;
    const changes = [];
    const invalid = (message) => res.status(400).json({ message });
    if (complaint.confirmedAt) return invalid('The citizen has confirmed this repair.');
    if (
      complaint.manualReviewRequired &&
      (String(manualReviewComplete) !== 'true' ||
        !categories.includes(category) ||
        !departments.includes(department) ||
        status !== 'Pending')
    )
      return invalid('Confirm a category and department before routing this pending report.');
    if (req.user.role === 'admin') {
      if (department && !departments.includes(department))
        return invalid('Choose a valid department.');
      if (category && !categories.includes(category))
        return invalid('Choose a valid category.');
      if (department && department !== complaint.department) complaint.assignedTo = null;
      const destination = department || complaint.department;
      if (assignedTo) {
        const officer = typeof assignedTo === 'string' && User.db.base.isObjectIdOrHexString(assignedTo)
          && await User.findOne({ _id: assignedTo, role: 'staff' });
        if (!officer || !canWork(officer, { department: destination, city: complaint.city,
          area: complaint.area, sector: complaint.sector }))
          return invalid('Choose a Department Officer who covers this location.');
      } else if (assignedTo === undefined && (wasHeld || destination !== complaint.department)) {
        complaint.assignedTo = await automaticOwner(complaint, destination);
      }
      if (assignedTo !== undefined) {
        if (String(complaint.assignedTo || '') !== assignedTo)
          changes.push(assignedTo ? 'Department Officer assigned.' : 'Department Officer assignment removed.');
        complaint.assignedTo = assignedTo || null;
      }
      if (complaint.manualReviewRequired) {
        complaint.manualReviewRequired = false;
        changes.push('Municipal Officer completed manual review.');
      }
      if (category && category !== complaint.category)
        changes.push('Category changed to ' + category + '.');
      if (department && department !== complaint.department)
        changes.push('Assigned to ' + department + '.');
      if (priority && !['Low', 'Medium', 'High'].includes(priority))
        return invalid('Choose a valid priority.');
      if (priority && priority !== complaint.priority) {
        if (complaint.status !== 'Resolved') {
          if (complaint.escalatedAt || (complaint.dueAt && complaint.dueAt <= new Date()))
            return invalid('An overdue report must stay at High priority until resolved.');
          const start = complaint.deadlineStartedAt || (complaint.dueAt ? complaint.createdAt : new Date());
          Object.assign(complaint, deadlineFor(priority, start));
        }
        changes.push('Priority changed to ' + priority + '.');
      }
      complaint.category = category || complaint.category;
      complaint.department = department || complaint.department;
      complaint.priority = priority || complaint.priority;
    }
    if (status && !['Pending', 'In Progress', 'Resolved'].includes(status))
      return invalid('Choose a valid status.');
    if (status === 'Resolved' && (complaint.status !== status || !complaint.resolutionPhoto)) {
      if (!req.file) return invalid('Attach an after-photo to mark the issue resolved.');
      const afterHash = await preparePhoto(req.file).catch(() => null);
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
      complaint.resolvedAt = new Date();
      complaint.resolutionPhoto = '/uploads/' + req.file.filename;
      changes.push('Repair photo submitted for citizen confirmation.');
    } else if (req.file) return invalid('Attach proof when marking a report resolved.');
    if (status && status !== complaint.status) {
      if (complaint.status === 'Resolved') {
        if (assignedTo === undefined) complaint.assignedTo = await ownerOnReopen(complaint);
        complaint.resolvedAt = null;
        Object.assign(complaint, deadlineFor(complaint.priority));
      }
      complaint.status = status;
      changes.push('Status set to ' + status + '.');
    }
    if (message?.trim()) changes.push(message.trim());
    // Community alerts carry a fixed event code. Officer notes remain private.
    let communityEvent;
    if (wasHeld) communityEvent = complaint.priority === 'High' ? 'newHigh' : 'new';
    else if (previousStatus !== complaint.status)
      communityEvent = previousStatus === 'Resolved' ? 'reopened' : complaint.status;
    else if (previousPriority !== complaint.priority && complaint.priority === 'High')
      communityEvent = 'high';
    complaint.updates.push({ message: changes.join(' ') || 'Complaint reviewed.', by: req.user._id, communityEvent });
    // Photo comparison can take long enough for the officer's coverage to change.
    if (req.file && req.user.role === 'staff') {
      const current = await User.findOne({ _id: req.user._id, role: 'staff' });
      if (!current || !canWork(current, complaint))
        return res.status(403).json({ message: 'This complaint is outside your jurisdiction.' });
    }
    await complaint.save();
    saved = true;
    await complaint.populate('citizen', 'name');
    await complaint.populate('assignedTo', 'name');
    res.json({ complaint: publicReport(complaint, req.user) });
  } catch (error) {
    if (error.name === 'VersionError')
      return res.status(409).json({ message: 'Report changed. Refresh and try again.' });
    next(error);
  } finally {
    if (!saved && req.file?.path) await discardPhoto(req.file);
  }
}

module.exports = { feedback, update };
