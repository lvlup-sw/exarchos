/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can, roleRank } from '#permissions';

/** The label of each role, as the member export prints it. */
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** The roles whose badge of the member table reads another text than the export label. */
const BADGE_LABELS = { viewer: 'Read-only' };

/** The roles whose badge has another tone than the neutral one. */
const BADGE_TONES = { owner: 'highlight' };

/** The longest name that the member table shows in full, in characters. */
const NAME_LIMIT = 28;

/** The number of milliseconds of one hour. */
const HOUR = 60 * 60 * 1000;

/** The number of milliseconds of one day. */
const DAY = 24 * HOUR;

/** Returns the label of a role. An unknown role shows as it is stored. */
export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

/** Returns the text of the role badge of the member table. Only the lowest role reads another text than its label. */
export function badgeLabel(role) {
  return BADGE_LABELS[role] ?? roleLabel(role);
}

/** Returns the tone of the role badge of the member table. Only the badge of an owner stands out. */
export function badgeTone(role) {
  return BADGE_TONES[role] ?? 'neutral';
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

/** Compares two members for the member table: by the rank of the role, then by name, then by address. Name and address are read with no regard to case. */
function compareForTable(left, right) {
  return (
    roleRank(left.role) - roleRank(right.role) ||
    compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
    compareText(normalizeEmail(left.email), normalizeEmail(right.email)) ||
    compareText(left.email, right.email)
  );
}

/** Returns the members in the order of the member table. The highest role comes first. */
export function orderMembers(members) {
  return [...members].sort(compareForTable);
}

/** Returns the name as the member table shows it. A name above the limit ends with the character `…` and has the length of the limit. */
export function displayName(name) {
  const characters = Array.from(String(name));
  if (characters.length <= NAME_LIMIT) return characters.join('');
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}…`;
}

/** Returns how long ago a member was active at the time `now`. Whole hours and whole days are rounded down. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const elapsed = new Date(now).getTime() - new Date(lastActiveAt).getTime();
  if (Number.isNaN(elapsed)) return 'Never';
  if (elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Returns the label of a selection of the given number of members. */
function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/**
 * Returns the facts of the bulk bar as `{ count, label, canChangeRole, canRemove }`.
 * An id that names no member of the list does not count.
 * An action is available only when the viewer can do it on each selected member, and never for an empty selection.
 */
export function bulkSummary(selection, members, viewer) {
  const ids = new Set(selection);
  const selected = members.filter((member) => ids.has(member.id));
  const count = selected.length;
  const allowed = (action) => count > 0 && selected.every((member) => can(viewer, action, member));
  return { count, label: selectionLabel(count), canChangeRole: allowed('member.changeRole'), canRemove: allowed('member.remove') };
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
