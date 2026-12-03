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

/** Returns the members in the order of the table: by role rank, then by name, then by address. Case does not count. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** The longest name that shows in full, counted in characters. */
const NAME_LIMIT = 28;

/** Returns a name for the table. A name of more than 28 characters shows as its first 27 characters and an ellipsis. */
export function displayName(name) {
  const characters = Array.from(String(name).trim());
  if (characters.length <= NAME_LIMIT) return characters.join('');
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}\u2026`;
}

/** Returns the last active text. N is the number of whole hours or days, rounded down. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const minutes = Math.floor((new Date(now).getTime() - new Date(lastActiveAt).getTime()) / 60000);
  if (minutes < 60) return 'Active now';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** Returns the label, the count and the available bulk actions of a selection. An id that names no member does not count. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection);
  const chosen = members.filter((member) => wanted.has(member.id));
  const count = chosen.length;
  const label = count === 1 ? '1 member selected' : `${count} members selected`;
  const allowed = (action) => count > 0 && chosen.every((member) => can(viewer, action, member));
  return { count, label, canChangeRole: allowed('member.changeRole'), canRemove: allowed('member.remove') };
}
