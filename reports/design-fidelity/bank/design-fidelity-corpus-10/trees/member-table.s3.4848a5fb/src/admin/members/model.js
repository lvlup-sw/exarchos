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

/** The label of each role in the badge of the table. A role that is not here reads as `roleLabel` gives it. */
const BADGE_LABELS = { viewer: 'Read-only' };

/** Returns the label of the role badge of the table. The export keeps `roleLabel`. */
export function badgeLabel(role) {
  return BADGE_LABELS[role] ?? roleLabel(role);
}

/** Returns the tone of the role badge: `highlight` for an owner, `neutral` for each other role. */
export function badgeTone(role) {
  return role === 'owner' ? 'highlight' : 'neutral';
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

/** The longest name that the table shows in full. */
const NAME_LIMIT = 28;

/** Returns the name of the table. A name of more than 28 characters gives its first 27 characters and an ellipsis. */
export function displayName(name) {
  const characters = Array.from(String(name));
  if (characters.length <= NAME_LIMIT) return String(name);
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}\u2026`;
}

/** The length of one minute, one hour and one day in milliseconds. */
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Returns the last activity as text: `Never`, `Active now`, `N h ago` or `N d ago`. N is rounded down. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined || lastActiveAt === '') return 'Never';
  const elapsed = Date.parse(now) - Date.parse(lastActiveAt);
  if (Number.isNaN(elapsed)) return 'Never';
  if (elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Returns the label of a selection count. */
function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/** Returns the bulk bar data. Only ids of members of the list count, and an action is available only on each selected member. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection ?? []);
  const selected = members.filter((member) => wanted.has(member.id));
  const count = selected.length;
  const allowed = (action) => count > 0 && viewer !== undefined && viewer !== null && selected.every((member) => can(viewer, action, member));
  return { count, label: selectionLabel(count), canChangeRole: allowed('member.changeRole'), canRemove: allowed('member.remove') };
}
