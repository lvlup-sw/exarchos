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

/** The longest name that the member table shows in full. */
export const NAME_LIMIT = 28;

/** The text of the role badge in the member table. The member export keeps the labels of `ROLE_LABELS`. */
export const ROLE_BADGE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Read-only' };

/** Returns the text and the tone of the role badge. An owner gets the highlight tone, and each other role the neutral tone. */
export function roleBadge(role) {
  return { label: ROLE_BADGE_LABELS[role] ?? roleLabel(role), tone: role === 'owner' ? 'highlight' : 'neutral' };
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

/** Tells if a name is too long to show in full. The count is in Unicode code points. */
export function isLongName(name) {
  return Array.from(String(name)).length > NAME_LIMIT;
}

/** Returns the name that the table shows. A long name keeps its first 27 code points and gets the character "…". */
export function displayName(name) {
  const text = String(name);
  if (!isLongName(text)) return text;
  return `${Array.from(text).slice(0, NAME_LIMIT - 1).join('')}…`;
}

/** The length of one hour and of one day in milliseconds. */
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Returns a time in milliseconds, or `NaN` for a missing or unreadable time. */
function timeOf(iso) {
  return iso === null || iso === undefined || iso === '' ? Number.NaN : Date.parse(iso);
}

/**
 * Returns the text of the Last active column. A missing or unreadable time gives "Never".
 * A missing `now` reads the clock. A time later than `now` counts as now.
 * Exactly 60 minutes gives "1 h ago", and exactly 24 hours gives "1 d ago".
 */
export function lastActiveLabel(lastActiveAt, now) {
  const last = timeOf(lastActiveAt);
  if (Number.isNaN(last)) return 'Never';
  const current = Number.isNaN(timeOf(now)) ? Date.now() : timeOf(now);
  const elapsed = Math.max(0, current - last);
  if (elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Returns the label of a selection count. */
export function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/**
 * Returns the summary of the bulk bar. Only an id that names one of `members` counts, and each id counts once.
 * An action is available only when the viewer can do it on each selected member. With no selected member, no action is available.
 */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection ?? []);
  const selected = members.filter((member) => wanted.has(member.id));
  const count = selected.length;
  const allowed = (action) => count > 0 && selected.every((member) => can(viewer, action, member));
  return { count, label: selectionLabel(count), canChangeRole: allowed('member.changeRole'), canRemove: allowed('member.remove') };
}
