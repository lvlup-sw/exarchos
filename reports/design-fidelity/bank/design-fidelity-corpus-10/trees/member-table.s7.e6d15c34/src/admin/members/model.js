/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can, roleRank } from '#permissions';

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

/** The longest name that the table shows in full. */
const NAME_LIMIT = 28;

/** The length of a long name before its ending mark. */
const NAME_KEPT = NAME_LIMIT - 1;

/** The number of milliseconds in one minute, one hour and one day. */
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Returns the members in the order of the table: by role, then by name, then by address, with no regard to case. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** Returns a name as the table shows it. A name of more than 28 characters keeps its first 27 and an ending mark. */
export function displayName(name) {
  const characters = Array.from(name);
  if (characters.length <= NAME_LIMIT) return name;
  return `${characters.slice(0, NAME_KEPT).join('')}…`;
}

/** Returns how long ago a member was active. A missing time of reading is the current time. */
export function lastActiveLabel(lastActiveAt, now = new Date().toISOString()) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const elapsed = new Date(now).getTime() - new Date(lastActiveAt).getTime();
  if (elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Returns the label of a selection of the given size. */
function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/** Returns the count, the label and the available actions of a selection. An id that names no member does not count. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection);
  const chosen = members.filter((member) => wanted.has(member.id));
  const every = (action) => chosen.length > 0 && chosen.every((member) => can(viewer, action, member));
  return {
    count: chosen.length,
    label: selectionLabel(chosen.length),
    canChangeRole: every('member.changeRole'),
    canRemove: every('member.remove'),
  };
}
