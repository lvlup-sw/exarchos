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

/** The most characters of a name that the table shows in full. */
const NAME_LIMIT = 28;

/** Returns the name as the table shows it. A name over the limit ends with an ellipsis. Characters count as code points. */
export function displayName(name) {
  const characters = Array.from(String(name));
  if (characters.length <= NAME_LIMIT) return String(name);
  return `${characters.slice(0, NAME_LIMIT - 1).join('')}…`;
}

/** Returns the rank of a role in the table. An unknown role comes after the known roles. */
function tableRank(role) {
  const index = Object.keys(ROLE_LABELS).indexOf(role);
  return index === -1 ? Object.keys(ROLE_LABELS).length : index;
}

/** Returns the members in the order of the table: by role, then by name, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      tableRank(left.role) - tableRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** Returns the label of the last activity. A missing or unreadable time gives "Never", and a time in the future gives "Active now". */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined || lastActiveAt === '') return 'Never';
  const then = new Date(lastActiveAt).getTime();
  if (Number.isNaN(then)) return 'Never';
  const minutes = Math.floor((new Date(now).getTime() - then) / 60000);
  if (!(minutes >= 60)) return 'Active now';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** Returns the label, the count and the available actions of a selection. Only an id of a member counts, and once. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection);
  const chosen = members.filter((member) => wanted.has(member.id));
  const count = chosen.length;
  return {
    count,
    label: count === 1 ? '1 member selected' : `${count} members selected`,
    canChangeRole: count > 0 && chosen.every((member) => can(viewer, 'member.changeRole', member)),
    canRemove: count > 0 && chosen.every((member) => can(viewer, 'member.remove', member)),
  };
}
