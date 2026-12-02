import { can, roleRank } from '#permissions';

/** The rules of the members screen as plain functions. This module returns data and no markup. */

/** The label of each role, as the member export prints it. */
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** Returns the label of a role. An unknown role shows as it is stored. */
export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

/** Compares two texts by their characters. */
function compareText(left, right) {
  if (left === right) return 0;
  return left < right ? -1 : 1;
}

/** Returns the members by name, with no regard to case. The member export prints this order. */
export function sortMembers(members) {
  return [...members].sort((left, right) => compareText(left.name.toLowerCase(), right.name.toLowerCase()));
}

/** Returns the members whose name or address holds the query, with no regard to case. An empty query keeps each member. */
export function filterMembers(members, query) {
  const wanted = query.trim().toLowerCase();
  if (wanted === '') return [...members];
  return members.filter((member) => member.name.toLowerCase().includes(wanted) || member.email.toLowerCase().includes(wanted));
}

/** Returns an address with no space around it and in lower case. */
export function normalizeEmail(text) {
  return String(text).trim().toLowerCase();
}

/** Tells if a text has the form of one address. */
export function isEmail(text) {
  return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(text);
}

/** Compares two texts with no regard to case. */
function compareFolded(left, right) {
  return compareText(left.toLowerCase(), right.toLowerCase());
}

/** Returns the members for the table: by role rank, then by name, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareFolded(left.name, right.name) ||
      compareFolded(left.email, right.email),
  );
}

/** The longest name that shows in full. */
const NAME_LIMIT = 28;

/** Returns a name for display. A name of more than 28 characters shows as its first 27 characters and an ellipsis. */
export function displayName(name) {
  const characters = Array.from(name);
  if (characters.length <= NAME_LIMIT) return name;
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}\u2026`;
}

/** The length of an hour and of a day, in milliseconds. */
const HOUR = 3600000;
const DAY = 24 * HOUR;

/** Returns the label of the last activity. No activity, or a time that does not parse, gives "Never". */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const then = Date.parse(lastActiveAt);
  if (Number.isNaN(then)) return 'Never';
  const age = Date.parse(now) - then;
  if (!(age >= HOUR)) return 'Active now';
  if (age < DAY) return `${Math.floor(age / HOUR)} h ago`;
  return `${Math.floor(age / DAY)} d ago`;
}

/** Returns the count, the label and the available actions of a selection. Only an id of a member counts. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection);
  const chosen = members.filter((member) => wanted.has(member.id));
  const count = chosen.length;
  const all = (action) => count > 0 && chosen.every((member) => can(viewer, action, member));
  return {
    count,
    label: count === 1 ? '1 member selected' : `${count} members selected`,
    canChangeRole: all('member.changeRole'),
    canRemove: all('member.remove'),
  };
}
