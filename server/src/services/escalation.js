const Complaint = require('../models/Complaint');
const escalationMessage = 'Deadline missed. Escalated to the Municipal Officer with High priority.';

// Older automatic entries have no author. Staff notes can contain the same words.
function isEscalation(update) {
  return !update.by && (update.message === escalationMessage ||
    update.message === 'Deadline missed. Escalated to admin with High priority.');
}

// The deadline, escalation flag and timeline entry change atomically. Two API
// processes checking the same database cannot escalate one deadline twice.
async function escalateOverdue(now = new Date()) {
  let count = 0;
  const due = {
    status: { $in: ['Pending', 'In Progress'] },
    dueAt: { $type: 'date', $lte: now },
    escalatedAt: null,
  };
  while (await Complaint.findOneAndUpdate(due, {
    $set: { escalatedAt: now, priority: 'High' },
    $inc: { __v: 1 },
    $push: { updates: {
      message: escalationMessage,
      communityEvent: 'escalated',
      createdAt: now,
    } },
  }).select('_id')) count++;
  return count;
}

// The 75% threshold also works for previously issued fixed deadlines.
async function warnApproaching(now = new Date()) {
  const start = { $ifNull: ['$deadlineStartedAt', '$createdAt'] };
  const window = {
    status: { $in: ['Pending', 'In Progress'] },
    escalatedAt: null,
    warnedAt: null,
    dueAt: { $gt: now },
    $expr: { $gte: [
      { $subtract: [now, start] },
      { $multiply: [0.75, { $subtract: ['$dueAt', start] }] },
    ] },
  };
  let count = 0;
  while (await Complaint.findOneAndUpdate(window, {
    $set: { warnedAt: now },
    $inc: { __v: 1 },
    $push: { updates: {
      message: 'Deadline approaching. At least 75% of the resolution time has passed.',
      createdAt: now,
    } },
  }).select('_id')) count++;
  return count;
}

function startEscalations() {
  let running = false;
  async function check() {
    if (running) return;
    running = true;
    try {
      const now = new Date();
      await escalateOverdue(now);
      await warnApproaching(now);
    } catch (error) {
      console.error('Deadline check failed. Retrying in one minute.', error.message);
    } finally {
      running = false;
    }
  }
  check();
  return setInterval(check, 60000).unref();
}

module.exports = { warnApproaching, escalateOverdue, startEscalations, isEscalation };
