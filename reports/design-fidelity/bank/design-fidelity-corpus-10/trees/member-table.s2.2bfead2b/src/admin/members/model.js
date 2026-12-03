/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can, roleRank } from '#permissions';

/** The label of each role, as the member export prints it. */
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** The label of each role in the role badge of the table. The stored role `viewer` reads `Read-only`. */
export const BADGE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Read-only' };

/** The longest name that the table shows in full. */
export const NAME_LIMIT = 28;

/** The minutes of one hour and of one day. */
const MINUTES_PER_HOUR = 60;
const MINUTES_PER_DAY = 24 * MINUTES_PER_HOUR;

/** Returns the label of a role. An unknown role shows as it is stored. */
export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

/** Returns the label of the role badge of the table. An unknown role shows as it is stored. */
export function badgeLabel(role) {
  return BADGE_LABELS[role] ?? role;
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

/** Returns the members in the order of the table: by role rank, then by name with no regard to case, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(String(left.email ?? '').toLowerCase(), String(right.email ?? '').toLowerCase()) ||
      compareText(String(left.email ?? ''), String(right.email ?? '')),
  );
}

/** Returns the name that the table shows. A name of more than 28 characters keeps its first 27 characters and an ellipsis. */
export function displayName(name) {
  const characters = Array.from(String(name));
  if (characters.length <= NAME_LIMIT) return characters.join('');
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}…`;
}

/** Returns the label of the last activity of a member, relative to the time `now`. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined || lastActiveAt === '') return 'Never';
  const minutes = Math.floor((Date.parse(now) - Date.parse(lastActiveAt)) / 60000);
  if (Number.isNaN(minutes)) return 'Never';
  if (minutes < MINUTES_PER_HOUR) return 'Active now';
  if (minutes < MINUTES_PER_DAY) return `${Math.floor(minutes / MINUTES_PER_HOUR)} h ago`;
  return `${Math.floor(minutes / MINUTES_PER_DAY)} d ago`;
}

/** Returns the members of the list whose id is in the selection. An id that names no member is left out. */
export function selectedMembers(selection, members) {
  const ids = new Set(selection);
  return members.filter((member) => ids.has(member.id));
}

/** Returns the summary of the selection: the count, its label and the bulk actions that the viewer can do on each selected member. */
export function bulkSummary(selection, members, viewer) {
  const selected = selectedMembers(selection, members);
  const count = selected.length;
  const label = count === 1 ? '1 member selected' : `${count} members selected`;
  const allowed = (action) => count > 0 && selected.every((member) => can(viewer, action, member));
  return { count, label, canChangeRole: allowed('member.changeRole'), canRemove: allowed('member.remove') };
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
