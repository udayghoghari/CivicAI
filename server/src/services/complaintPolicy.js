

const { isEscalation } = require('./escalation');

// Expose support totals without disclosing which residents voted.
function publicReport(report, viewer) {
  const { supporters, photoHash: _hash, ...fields } = report.toObject();
  // Both populated authors and raw ObjectIds occur in API responses.
  const reporterId = String(fields.citizen?._id ?? fields.citizen);
  const hide = fields.hideIdentity && viewer?.role !== 'admin' &&
    !(viewer?.role === 'citizen' && String(viewer._id) === reporterId);
  if (hide) fields.citizen = null;
  for (const update of fields.updates || []) {
    if (isEscalation(update)) update.escalation = true;
    if (hide && update.by && (!report.citizen || String(update.by._id ?? update.by) === reporterId))
      delete update.by;
  }
  return { ...fields, supportCount: supporters?.length || 0 };
}

const overdue = () => ({ status: { $ne: 'Resolved' }, dueAt: { $lte: new Date() } });
module.exports = { publicReport, overdue };
