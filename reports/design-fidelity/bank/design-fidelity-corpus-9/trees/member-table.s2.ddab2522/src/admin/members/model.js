/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can, roleRank } from '#permissions';

/** The label of each role, as the member export prints it. */
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** The label of each role in the badge of the member table. The export does not use these labels. */
export const ROLE_BADGE_LABELS = { ...ROLE_LABELS, viewer: 'Read-only' };

/** The badge tone of each role that does not have the neutral tone. */
const ROLE_BADGE_TONES = { owner: 'highlight' };

/** The largest number of characters of a name that shows in full. */
const NAME_LIMIT = 28;

/** The number of milliseconds of one minute, one hour and one day. */
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Returns the label of a role. An unknown role shows as it is stored. */
export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

/** Returns the label of a role for the badge of the member table. An unknown role shows as it is stored. */
export function roleBadgeLabel(role) {
  return Object.hasOwn(ROLE_BADGE_LABELS, role) ? ROLE_BADGE_LABELS[role] : role;
}

/** Returns the tone of the badge of a role. Only the highest role has a tone that is not neutral. */
export function roleBadgeTone(role) {
  return Object.hasOwn(ROLE_BADGE_TONES, role) ? ROLE_BADGE_TONES[role] : 'neutral';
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

/** Compares two members for the table: by the rank of the role, then by name, then by address. */
function compareForTable(left, right) {
  return (
    roleRank(left.role) - roleRank(right.role) ||
    compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
    compareText(left.email.toLowerCase(), right.email.toLowerCase()) ||
    compareText(left.email, right.email)
  );
}

/** Returns the members in the order of the table. The name and the address are compared with no regard to case. */
export function orderMembers(members) {
  return [...members].sort(compareForTable);
}

/** Returns the name as the table shows it. A name above the limit keeps its first characters and ends with `…`. */
export function displayName(name) {
  const characters = Array.from(String(name));
  return characters.length > NAME_LIMIT ? `${characters.slice(0, NAME_LIMIT - 1).join('')}…` : characters.join('');
}

/** Returns the time of an ISO text in milliseconds. A missing time gives the present time. */
function timeOf(iso) {
  return iso === undefined || iso === null ? Date.now() : Date.parse(iso);
}

/** Returns how long ago a member was active, measured from `now`. A member with no activity reads `Never`. */
export function lastActiveLabel(lastActiveAt, now) {
  const last = lastActiveAt === undefined || lastActiveAt === null ? Number.NaN : Date.parse(lastActiveAt);
  if (Number.isNaN(last)) return 'Never';
  const elapsed = timeOf(now) - last;
  if (elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Returns the members whose name or address holds the query, with no regard to case. An empty query keeps each member. */
export function filterMembers(members, query) {
  const wanted = query.trim().toLowerCase();
  if (wanted === '') return [...members];
  return members.filter((member) => member.name.toLowerCase().includes(wanted) || member.email.toLowerCase().includes(wanted));
}

/** Returns the members of the list that the selection names. An id that names no member is ignored. */
export function selectedMembers(selection, members) {
  const ids = new Set(selection);
  return members.filter((member) => ids.has(member.id));
}

/**
 * Returns the selection as the bulk bar shows it: the count, the label and the available actions.
 * An action is available only when the viewer can do it on each selected member.
 */
export function bulkSummary(selection, members, viewer) {
  const selected = selectedMembers(selection, members);
  const count = selected.length;
  const allows = (action) => count > 0 && selected.every((member) => can(viewer, action, member));
  return {
    count,
    label: count === 1 ? '1 member selected' : `${count} members selected`,
    canChangeRole: allows('member.changeRole'),
    canRemove: allows('member.remove'),
  };
}

/** Returns an address with no space around it and in lower case. */
export function normalizeEmail(text) {
  return String(text).trim().toLowerCase();
}

/** Tells if a text has the form of one address. */
export function isEmail(text) {
  return /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(text);
}
