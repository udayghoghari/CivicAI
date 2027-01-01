// Role codes and stored queue values are part of the existing API.
export const roleNames = {
  citizen: 'Citizen',
  admin: 'Municipal Officer',
  staff: 'Department Officer',
};

export function displayName(user) {
  return user.name === 'CivicAI Administrator' ? 'CivicAI Municipal Officer' : user.name;
}

// Only map known system sentences from earlier installations.
export const previousMessages = new Map([
  ['Deadline missed. Escalated to admin with High priority.', 'Deadline missed. Escalated to the Municipal Officer with High priority.'],
  ['A resident supported this issue.', 'A citizen supported this issue.'],
  ['Staff member assigned.', 'Department Officer assigned.'],
  ['Staff assignment removed.', 'Department Officer assignment removed.'],
  ['Admin completed manual review.', 'Municipal Officer completed manual review.'],
]);
