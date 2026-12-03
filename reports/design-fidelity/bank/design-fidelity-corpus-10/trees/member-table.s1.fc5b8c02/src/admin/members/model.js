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

/** The longest name that shows in full. */
const NAME_LIMIT = 28;

/** Returns the members in the order of the table: by role, then by name, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** Returns a name that fits the table. A name that is too long loses its end and gets an ellipsis. */
export function displayName(name) {
  const text = String(name);
  return text.length > NAME_LIMIT ? `${text.slice(0, NAME_LIMIT - 1)}…` : text;
}

/** Returns the time of an ISO text in milliseconds, or `NaN` for a missing or invalid text. */
function timeOf(iso) {
  return iso === null || iso === undefined ? Number.NaN : new Date(iso).getTime();
}

/** Returns how long ago a member was active. A missing or invalid `now` is the current time. */
export function lastActiveLabel(lastActiveAt, now) {
  const then = timeOf(lastActiveAt);
  if (Number.isNaN(then)) return 'Never';
  const current = timeOf(now);
  const reference = Number.isNaN(current) ? Date.now() : current;
  const minutes = Math.floor((reference - then) / 60000);
  if (minutes < 60) return 'Active now';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** Returns the label of a selection of members. */
function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/** Returns the size of the selection, its label and which bulk action the viewer can do. Ids that name no member are ignored. */
export function bulkSummary(selection, members, viewer) {
  const wanted = new Set(selection);
  const chosen = members.filter((member) => wanted.has(member.id));
  const unique = [...new Map(chosen.map((member) => [member.id, member])).values()];
  const everyone = (action) => unique.length > 0 && unique.every((member) => can(viewer, action, member));
  return {
    count: unique.length,
    label: selectionLabel(unique.length),
    canChangeRole: everyone('member.changeRole'),
    canRemove: everyone('member.remove'),
  };
}
