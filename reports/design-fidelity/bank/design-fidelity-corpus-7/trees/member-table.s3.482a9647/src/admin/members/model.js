/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can } from '#permissions';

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

/** The label of each role in the badge of the member table. The lowest role reads `Read-only`. */
export const BADGE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Read-only' };

/** The roles of the member table, from the first row group to the last. */
const TABLE_ROLE_ORDER = ['owner', 'admin', 'member', 'viewer'];

/** Returns the label of a role for the badge of the member table. */
export function badgeLabel(role) {
  return BADGE_LABELS[role] ?? role;
}

/** Returns the position of a role in the table. An unknown role comes last. */
function tableRank(role) {
  const index = TABLE_ROLE_ORDER.indexOf(role);
  return index === -1 ? TABLE_ROLE_ORDER.length : index;
}

/** Returns the members for the table: by role, then by name with no regard to case, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      tableRank(left.role) - tableRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** The longest name that shows in full. */
const NAME_LIMIT = 28;

/** Returns a name of at most 28 characters. A longer name shows as its first 27 characters and an ellipsis. */
export function displayName(name) {
  const characters = Array.from(String(name));
  return characters.length <= NAME_LIMIT ? String(name) : `${characters.slice(0, NAME_LIMIT - 1).join('')}…`;
}

/** Returns the time of the last activity as text: `Never`, `Active now`, `N h ago` or `N d ago`. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const minutes = Math.floor((new Date(now).getTime() - new Date(lastActiveAt).getTime()) / 60000);
  if (minutes < 60) return 'Active now';
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

/** Returns the label, the count and the available actions of a selection. An id that names no member does not count. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection);
  const selected = members.filter((member) => wanted.has(member.id));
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
