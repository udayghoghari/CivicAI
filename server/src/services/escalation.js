const Complaint = require('../models/Complaint');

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
      message: 'Deadline missed. Escalated to admin with High priority.',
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
      await escalateOverdue();
    } catch (error) {
      console.error('Deadline check failed. Retrying in one minute.', error.message);
    } finally {
      running = false;
    }
  }
  check();
  return setInterval(check, 60000).unref();
}

module.exports = { escalateOverdue, startEscalations };
