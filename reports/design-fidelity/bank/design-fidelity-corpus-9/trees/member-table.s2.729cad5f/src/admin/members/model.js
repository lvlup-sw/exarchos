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

/** The length of one hour and of one day in milliseconds. */
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Returns the members in the order of the table: by role rank, then by name with no regard to case, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()) ||
      compareText(left.email, right.email),
  );
}

/** Returns the name as the table shows it. A name of more than 28 characters keeps its first 27 characters and gets an ellipsis. */
export function displayName(name) {
  const characters = Array.from(String(name));
  if (characters.length <= NAME_LIMIT) return characters.join('');
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}\u2026`;
}

/** Returns the text of the last activity at the time `now`. The counts of hours and days are rounded down. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined || lastActiveAt === '') return 'Never';
  const at = new Date(lastActiveAt).getTime();
  if (Number.isNaN(at)) return 'Never';
  const elapsed = new Date(now).getTime() - at;
  if (elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Returns the label of a selection of `count` members. */
export function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/** Returns the selected members, in the order of the list. An id with no member is left out. */
export function selectedMembers(selection, members) {
  const wanted = new Set(selection);
  return members.filter((member) => wanted.has(member.id));
}

/** Tells if the viewer can do the action on each member of a list that is not empty. */
function canOnEach(viewer, action, members) {
  return members.length > 0 && members.every((member) => can(viewer, action, member));
}

/** Returns the summary of the bulk bar: the count, its label and the bulk actions that the viewer can do on each selected member. */
export function bulkSummary(selection, members, viewer) {
  const selected = selectedMembers(selection, members);
  return {
    count: selected.length,
    label: selectionLabel(selected.length),
    canChangeRole: canOnEach(viewer, 'member.changeRole', selected),
    canRemove: canOnEach(viewer, 'member.remove', selected),
  };
}
