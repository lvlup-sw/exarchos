/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can, roleRank } from '#permissions';

/** The label of each role, as the member export prints it. */
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** Returns the label of a role. An unknown role shows as it is stored. */
export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

/** The label of each role on the badge of the member table. The export keeps the labels of `ROLE_LABELS`. */
export const BADGE_LABELS = { ...ROLE_LABELS, viewer: 'Read-only' };

/** Returns the badge label of a role. An unknown role shows as it is stored. */
export function badgeLabel(role) {
  return BADGE_LABELS[role] ?? role;
}

/** The longest name that the member table shows in full, in Unicode characters. */
export const NAME_LIMIT = 28;

/** The number of milliseconds in one hour. */
const HOUR = 60 * 60 * 1000;

/** The number of milliseconds in one day. */
const DAY = 24 * HOUR;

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

/** Returns the members in the order of the member table: by role, then by name and then by address, each with no regard to case. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()) ||
      compareText(left.email, right.email),
  );
}

/** Returns the name that the member table shows. A name of more than 28 Unicode characters keeps its first 27 characters and gets "…". */
export function displayName(name) {
  const characters = Array.from(String(name));
  if (characters.length <= NAME_LIMIT) return String(name);
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}…`;
}

/**
 * Returns the last activity of a member as a text: "Never", "Active now", "N h ago" or "N d ago".
 * N is the number of whole hours or whole days. A time after `now` reads "Active now".
 */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined || lastActiveAt === '') return 'Never';
  const elapsed = Date.parse(now) - Date.parse(lastActiveAt);
  if (Number.isNaN(elapsed)) return 'Never';
  if (elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Returns the label of a selection: "1 member selected", or "N members selected" for each other count. */
export function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/**
 * Returns the summary of a selection: the count, the label and the bulk actions that the viewer can do.
 * Only an id that names a member of the list counts. An action is available only when the viewer can do it on each selected member.
 */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection ?? []);
  const selected = members.filter((member) => wanted.has(member.id));
  const count = selected.length;
  const allowed = (action) => count > 0 && selected.every((member) => can(viewer ?? {}, action, member));
  return { count, label: selectionLabel(count), canChangeRole: allowed('member.changeRole'), canRemove: allowed('member.remove') };
}
