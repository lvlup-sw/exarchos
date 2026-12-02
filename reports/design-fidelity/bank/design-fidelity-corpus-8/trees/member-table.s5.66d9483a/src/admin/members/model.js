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

/** The label of each role on the badge of the member table. The table shows a viewer as "Read-only", and the export keeps "Viewer". */
const BADGE_LABELS = { ...ROLE_LABELS, viewer: 'Read-only' };

/** Returns the label of a role on the badge of the member table. An unknown role shows as it is stored. */
export function badgeLabel(role) {
  return BADGE_LABELS[role] ?? role;
}

/** Returns the tone of the badge of a role. An owner has the highlight tone, and each other role has the neutral tone. */
export function badgeTone(role) {
  return role === 'owner' ? 'highlight' : 'neutral';
}

/** Returns the members in the order of the table: by role, then by name with no regard to case, then by email address. An unknown role comes last. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(String(left.email ?? '').toLowerCase(), String(right.email ?? '').toLowerCase()) ||
      compareText(String(left.email ?? ''), String(right.email ?? '')),
  );
}

/** The longest name that the table shows in full, in characters. */
const NAME_LIMIT = 28;

/** Returns the name as the table shows it. A name of more than 28 characters gives its first 27 characters and "…". */
export function displayName(name) {
  const characters = Array.from(String(name));
  if (characters.length <= NAME_LIMIT) return String(name);
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}…`;
}

/** The length of one hour and of one day, in milliseconds. */
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Returns the label of the last activity. A time later than `now` counts as activity now. Exactly one hour gives "1 h ago", and exactly one day gives "1 d ago". */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined || lastActiveAt === '') return 'Never';
  const elapsed = Date.parse(now) - Date.parse(lastActiveAt);
  if (Number.isNaN(elapsed)) return 'Never';
  if (elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Returns the label of a selection of `count` members. */
export function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/** Returns the summary of the selection for the bulk bar. Only the given members count, so an id of a member that is not in the list is left out. An action is available only when the viewer can do it on each selected member. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection ?? []);
  const selected = members.filter((member) => wanted.has(member.id));
  const allowed = (action) => selected.length > 0 && selected.every((member) => can(viewer, action, member));
  return {
    count: selected.length,
    label: selectionLabel(selected.length),
    canChangeRole: allowed('member.changeRole'),
    canRemove: allowed('member.remove'),
  };
}
