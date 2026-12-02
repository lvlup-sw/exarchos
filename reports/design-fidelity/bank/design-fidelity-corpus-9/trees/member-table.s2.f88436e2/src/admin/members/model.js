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

/** The label of each role in the member table. The lowest role has a display name. */
const DISPLAY_ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Read-only' };

/** The longest name that shows in full, and the length of a shortened name. */
const NAME_LIMIT = 28;

/** Returns the label of a role in the member table. */
export function displayRole(role) {
  return DISPLAY_ROLE_LABELS[role] ?? role;
}

/** Returns the members by role, then by name with no regard to case, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** Returns a name as it shows in the table. A name of more than 28 characters keeps its first 27 and an ellipsis. */
export function displayName(name) {
  const characters = Array.from(name);
  return characters.length > NAME_LIMIT ? `${characters.slice(0, NAME_LIMIT - 1).join('')}\u2026` : name;
}

/** Returns the time of the last activity as text. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const minutes = Math.floor((new Date(now).getTime() - new Date(lastActiveAt).getTime()) / 60000);
  if (minutes < 60) return 'Active now';
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

/** Returns the selected members of the list. An id that names no member does not count. */
function selectedMembers(selection, members) {
  const wanted = new Set(selection);
  return members.filter((member) => wanted.has(member.id));
}

/** Returns the count, the label and the available actions of a selection. */
export function bulkSummary(selection, members, viewer) {
  const chosen = selectedMembers(selection, members);
  const count = chosen.length;
  const allowed = (action) => count > 0 && chosen.every((member) => can(viewer, action, member));
  return {
    count,
    label: count === 1 ? '1 member selected' : `${count} members selected`,
    canChangeRole: allowed('member.changeRole'),
    canRemove: allowed('member.remove'),
  };
}
