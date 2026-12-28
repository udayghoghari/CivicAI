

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

module.exports = { publicReport, overdue, targetDate };
