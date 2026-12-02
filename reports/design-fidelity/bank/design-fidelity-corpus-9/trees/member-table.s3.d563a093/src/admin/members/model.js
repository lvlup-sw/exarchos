/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can, roleRank } from '#permissions';

/** The label of each role, as the member export prints it. */
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** The label of each role in the badge of the member table. The lowest role has its own display name there. */
const BADGE_LABELS = { ...ROLE_LABELS, viewer: 'Read-only' };

/** The tone of the badge of each role that does not have the neutral badge. */
const BADGE_TONES = { owner: 'highlight' };

/** The longest name that the member table shows in full, in characters. */
const NAME_LIMIT = 28;

/** The number of milliseconds in one hour. */
const HOUR = 60 * 60 * 1000;

/** The number of hours in one day. */
const HOURS_OF_DAY = 24;

/** Returns the label of a role. An unknown role shows as it is stored. */
export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

/** Returns the label of a role in the badge of the member table. An unknown role shows as it is stored. */
export function roleBadgeLabel(role) {
  return BADGE_LABELS[role] ?? role;
}

/** Returns the tone of the badge of a role. Only the owner has a tone of its own. */
export function roleBadgeTone(role) {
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

/** Compares two members for the member table: by role, then by name, then by address. Case decides only between two equal addresses. */
function compareForTable(left, right) {
  return (
    roleRank(left.role) - roleRank(right.role) ||
    compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
    compareText(left.email.toLowerCase(), right.email.toLowerCase()) ||
    compareText(left.email, right.email)
  );
}

/** Returns the members in the order of the member table. The highest role comes first, and an unknown role comes last. */
export function orderMembers(members) {
  return [...members].sort(compareForTable);
}

/** Returns the name as the member table shows it. A name that is too long keeps one character less than the limit and ends in `…`. */
export function displayName(name) {
  const characters = Array.from(String(name));
  if (characters.length <= NAME_LIMIT) return characters.join('');
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}…`;
}

/** Returns how long ago a member was active at the time `now`. Each time is an ISO text, and a member with no activity has none. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined || lastActiveAt === '') return 'Never';
  const elapsed = Date.parse(now) - Date.parse(lastActiveAt);
  if (Number.isNaN(elapsed)) return 'Never';
  const hours = Math.floor(elapsed / HOUR);
  if (hours < 1) return 'Active now';
  if (hours < HOURS_OF_DAY) return `${hours} h ago`;
  return `${Math.floor(hours / HOURS_OF_DAY)} d ago`;
}

/** Returns the label of a selection of the given number of members. */
function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/**
 * Returns the summary of a selection: `{ count, label, canChangeRole, canRemove }`.
 * An id that names no member of the list does not count.
 * An action is available only when the permission rules let the viewer do it on each selected member.
 */
export function bulkSummary(selection, members, viewer) {
  const ids = new Set(selection);
  const selected = members.filter((member) => ids.has(member.id));
  const allowed = (action) => selected.length > 0 && selected.every((member) => can(viewer, action, member));
  return {
    count: selected.length,
    label: selectionLabel(selected.length),
    canChangeRole: allowed('member.changeRole'),
    canRemove: allowed('member.remove'),
  };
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
