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

/** The roles in the order of the table. An unknown role comes last. */
const TABLE_ROLE_ORDER = ['owner', 'admin', 'member', 'viewer'];

/** The longest name that shows in full. */
const NAME_LIMIT = 28;

/** Returns the place of a role in the order of the table. */
function tableRank(role) {
  const index = TABLE_ROLE_ORDER.indexOf(role);
  return index === -1 ? TABLE_ROLE_ORDER.length : index;
}

/** Returns the members by role, then by name with no regard to case, then by address. The input stays as it is. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      tableRank(left.role) - tableRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** Returns a name as it shows. A name of more than 28 characters shows as its first 27 characters and an ellipsis. */
export function displayName(name) {
  const characters = Array.from(name);
  return characters.length > NAME_LIMIT ? `${characters.slice(0, NAME_LIMIT - 1).join('')}\u2026` : name;
}

/** Returns the text of the last activity of a member. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const hours = Math.floor((new Date(now).getTime() - new Date(lastActiveAt).getTime()) / 3600000);
  if (hours < 1) return 'Active now';
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** Returns the count and the label of the selection, and which bulk actions the viewer can do on each selected member. */
export function bulkSummary(selection, members, viewer) {
  const chosen = members.filter((member) => selection.includes(member.id));
  const count = chosen.length;
  const allowed = (action) => count > 0 && chosen.every((member) => can(viewer, action, member));
  return {
    count,
    label: count === 1 ? '1 member selected' : `${count} members selected`,
    canChangeRole: allowed('member.changeRole'),
    canRemove: allowed('member.remove'),
  };
}
