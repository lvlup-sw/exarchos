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

/** Compares two members by role rank, then by name with no regard to case, then by address. */
function compareForTable(left, right) {
  const byRole = roleRank(left.role) - roleRank(right.role);
  if (byRole !== 0) return byRole;
  const byName = compareText(left.name.toLowerCase(), right.name.toLowerCase());
  if (byName !== 0) return byName;
  const byEmail = compareText(left.email.toLowerCase(), right.email.toLowerCase());
  return byEmail !== 0 ? byEmail : compareText(left.email, right.email);
}

/** Returns the members in the order of the table: by role from owner to viewer, then by name, then by address. */
export function orderMembers(members) {
  return [...members].sort(compareForTable);
}

/** The longest name that the table shows in full. */
const NAME_LIMIT = 28;

/** Returns the name that the table shows. A name of more than 28 characters keeps its first 27 characters and gets an ellipsis. */
export function displayName(name) {
  const characters = Array.from(String(name));
  if (characters.length <= NAME_LIMIT) return String(name);
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}\u2026`;
}

/** The length of one hour in milliseconds. */
const HOUR = 60 * 60 * 1000;

/** The length of one day in milliseconds. */
const DAY = 24 * HOUR;

/** Returns the label of the last activity of a member at the time `now`. N is a count of whole hours or whole days. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined || lastActiveAt === '') return 'Never';
  const elapsed = Date.parse(now) - Date.parse(lastActiveAt);
  if (elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Returns the label of a selection of `count` members. */
function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/** Returns the summary of the selection: the count, its label, and the bulk actions that the viewer can do on each selected member. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection);
  const selected = members.filter((member) => wanted.has(member.id));
  const count = selected.length;
  const allows = (action) => count > 0 && selected.every((member) => can(viewer, action, member));
  return { count, label: selectionLabel(count), canChangeRole: allows('member.changeRole'), canRemove: allows('member.remove') };
}
