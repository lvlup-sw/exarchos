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

/** The role text of the badge in the member table. */
export function badgeLabel(role) {
  return role === 'viewer' ? 'Read-only' : roleLabel(role);
}

/** The longest name that shows in full, counted in characters. */
const NAME_LIMIT = 28;

/** Compares two texts with no regard to case, then by their characters. */
function compareNoCase(left, right) {
  return compareText(left.toLowerCase(), right.toLowerCase()) || compareText(left, right);
}

/** Returns the members for the table: by role, then by name, then by address. The input list stays as it is. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) => roleRank(left.role) - roleRank(right.role) || compareNoCase(left.name, right.name) || compareNoCase(left.email, right.email),
  );
}

/** Returns the name as it shows in the table. A name of more than 28 characters keeps its first 27 and an ellipsis. */
export function displayName(name) {
  const characters = Array.from(String(name));
  return characters.length > NAME_LIMIT ? `${characters.slice(0, NAME_LIMIT - 1).join('')}…` : String(name);
}

/** Returns the text of the last activity. An invalid or missing date reads Never. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const then = new Date(lastActiveAt).getTime();
  if (Number.isNaN(then)) return 'Never';
  const minutes = Math.floor((new Date(now).getTime() - then) / 60000);
  if (minutes < 60) return 'Active now';
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} d ago`;
}

/** Returns the label and the available actions of a selection. Ids that name no member do not count. */
export function bulkSummary(selection, members, viewer) {
  const chosen = new Set(selection);
  const selected = members.filter((member) => chosen.has(member.id));
  const count = selected.length;
  return {
    count,
    label: count === 1 ? '1 member selected' : `${count} members selected`,
    canChangeRole: count > 0 && selected.every((member) => can(viewer, 'member.changeRole', member)),
    canRemove: count > 0 && selected.every((member) => can(viewer, 'member.remove', member)),
  };
}
