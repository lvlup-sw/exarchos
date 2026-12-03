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

/** Returns the members in the order of the table: by role, then by name with no regard to case, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** The longest name that shows in full. */
const NAME_LIMIT = 28;

/** Returns a name as it shows in the table. A name of more than 28 characters keeps 27 and ends with an ellipsis. */
export function displayName(name) {
  const characters = [...String(name)];
  return characters.length > NAME_LIMIT ? `${characters.slice(0, NAME_LIMIT - 1).join('')}…` : String(name);
}

/** Returns the time since the last activity: Never, Active now, N h ago or N d ago, with N rounded down. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const then = new Date(lastActiveAt).getTime();
  const current = new Date(now).getTime();
  if (Number.isNaN(then) || Number.isNaN(current)) return 'Never';
  const minutes = Math.floor((current - then) / 60000);
  if (minutes < 60) return 'Active now';
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} d ago`;
}

/** Returns the count and the label of the selection, and which bulk actions the viewer can do on each selected member. Ids that name no member are ignored. */
export function bulkSummary(selection, members, viewer) {
  const chosen = new Set(selection);
  const selected = members.filter((member) => chosen.has(member.id));
  const count = selected.length;
  const every = (action) => count > 0 && selected.every((member) => can(viewer, action, member));
  return {
    count,
    label: count === 1 ? '1 member selected' : `${count} members selected`,
    canChangeRole: every('member.changeRole'),
    canRemove: every('member.remove'),
  };
}
