const Complaint = require('../models/Complaint');
const User = require('../models/User');
const path = require('path');
const { compareRepair } = require('../services/repairReview');
const { categories, departments } = require('../complaintOptions');
const { preparePhoto, discardPhoto, uploadDir } = require('../middleware/upload');
const { publicReport, targetDate } = require('../services/complaintPolicy');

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

async function update(req, res, next) {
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
    await complaint.populate('citizen', 'name');
    await complaint.populate('assignedTo', 'name');
    res.json({ complaint: publicReport(complaint) });
  } catch (error) {
    if (error.name === 'VersionError')
      return res.status(409).json({ message: 'Report changed. Refresh and try again.' });
    next(error);
  } finally {
    if (!saved && req.file?.path) await discardPhoto(req.file);
  }
}

module.exports = { feedback, update };
