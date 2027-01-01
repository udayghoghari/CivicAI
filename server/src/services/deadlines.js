const hours = require('../../../shared/priorityHours.json');

const duration = priority => hours[priority] * 3600000;

function deadlineFor(priority, start = new Date()) {
  return {
    deadlineStartedAt: start,
    dueAt: new Date(start.getTime() + duration(priority)),
    warnedAt: null,
    escalatedAt: null,
  };
}

// Apply a vote and its deadline change in the same database write. An old
// report with no target starts its first clock when its priority changes.
function votePriorityStage() {
  const first = { $and: [
    { $eq: [{ $size: '$supporters' }, 1] },
    { $eq: ['$priority', 'Low'] },
  ] };
  const third = { $and: [
    { $eq: [{ $size: '$supporters' }, 3] },
    { $ne: ['$priority', 'High'] },
  ] };
  const changed = { $or: [first, third] };
  const start = { $ifNull: ['$deadlineStartedAt', { $cond: ['$dueAt', '$createdAt', '$$NOW'] }] };
  const reschedule = { $and: [changed, { $or: [
    { $not: ['$dueAt'] }, { $gt: ['$dueAt', '$$NOW'] },
  ] }] };
  return { $set: {
    priority: { $cond: [first, 'Medium', { $cond: [third, 'High', '$priority'] }] },
    deadlineStartedAt: { $cond: [reschedule, start, '$deadlineStartedAt'] },
    dueAt: { $cond: [reschedule,
      { $add: [start, { $cond: [first, duration('Medium'), duration('High')] }] },
      '$dueAt',
    ] },
    warnedAt: { $cond: [reschedule, null, '$warnedAt'] },
  } };
}

module.exports = { deadlineFor, votePriorityStage };
