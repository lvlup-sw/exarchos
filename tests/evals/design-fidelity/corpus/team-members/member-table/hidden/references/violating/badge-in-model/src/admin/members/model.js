/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can, roleRank } from '#permissions';
import { badge } from '#ui-kit';

/** The label of each role, as the member export prints it. */
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** The longest name that the table shows in full, in characters. */
const NAME_LIMIT = 28;

/** The minutes of one hour and of one day. */
const HOUR = 60;
const DAY = 24 * HOUR;

/** Returns the label of a role. An unknown role shows as it is stored. */
export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

/** Returns the badge of a role. The role `viewer` reads `Read-only` in the table, and an owner has the highlight tone. */
export function roleBadge(role) {
  return badge({ label: role === 'viewer' ? 'Read-only' : roleLabel(role), tone: role === 'owner' ? 'highlight' : 'neutral' });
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

/** Returns the members in table order: by the rank of the role, then by name with no regard to case, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email, right.email),
  );
}

/** Returns the members whose name or address holds the query, with no regard to case. An empty query keeps each member. */
export function filterMembers(members, query) {
  const wanted = query.trim().toLowerCase();
  if (wanted === '') return [...members];
  return members.filter((member) => member.name.toLowerCase().includes(wanted) || member.email.toLowerCase().includes(wanted));
}

/** Returns the name as the table shows it. A name above the limit is cut, and its last character is an ellipsis. */
export function displayName(name) {
  return name.length > NAME_LIMIT ? `${name.slice(0, NAME_LIMIT - 1)}…` : name;
}

/** Returns the text of the last activity of a member: `Never`, `Active now`, whole hours or whole days. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null) return 'Never';
  const minutes = Math.floor((Date.parse(now) - Date.parse(lastActiveAt)) / 60_000);
  if (minutes < HOUR) return 'Active now';
  if (minutes < DAY) return `${Math.floor(minutes / HOUR)} h ago`;
  return `${Math.floor(minutes / DAY)} d ago`;
}

/** Returns the state of the bulk bar: the count of selected members, its label, and which actions the viewer can do on each of them. */
export function bulkSummary(selection, members, viewer) {
  const selected = members.filter((member) => selection.includes(member.id));
  const count = selected.length;
  return {
    count,
    label: `${count} ${count === 1 ? 'member' : 'members'} selected`,
    canChangeRole: count > 0 && selected.every((member) => can(viewer, 'member.changeRole', member)),
    canRemove: count > 0 && selected.every((member) => can(viewer, 'member.remove', member)),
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
