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

/** The text that the role badge of the member table shows. */
export const ROLE_BADGE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Read-only' };

/** Returns the text of the role badge. An unknown role shows as it is stored. */
export function roleBadgeLabel(role) {
  return ROLE_BADGE_LABELS[role] ?? role;
}

/** Returns the rank of a role in the order of the table. An unknown role comes last. */
function rank(role) {
  const index = ROLE_RANK.indexOf(role);
  return index === -1 ? ROLE_RANK.length : index;
}

/** The roles in the order of the table. */
const ROLE_RANK = ['owner', 'admin', 'member', 'viewer'];

/** Returns the members by role, then by name with no regard to case, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      rank(left.role) - rank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** Returns a name for the table. A name of more than 28 characters shows as its first 27 characters and an ellipsis. */
export function displayName(name) {
  const letters = Array.from(name);
  return letters.length > 28 ? `${letters.slice(0, 27).join('')}…` : name;
}

/** Returns the label of the last activity: Never, Active now, N h ago or N d ago. */
export function lastActiveLabel(lastActiveAt, now = new Date().toISOString()) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const minutes = (Date.parse(now) - Date.parse(lastActiveAt)) / 60000;
  if (minutes < 60) return 'Active now';
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} d ago`;
}

/** Returns the count and the label of a selection, and the bulk actions that the viewer can do on it. An id that names no member is not counted. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection);
  const chosen = members.filter((member) => wanted.has(member.id));
  const count = chosen.length;
  const allowed = (action) => count > 0 && chosen.every((member) => can(viewer, action, member));
  return {
    count,
    label: count === 1 ? '1 member selected' : `${count} members selected`,
    canChangeRole: allowed('member.changeRole'),
    canRemove: allowed('member.remove'),
  };
}
