/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can, roleRank } from '#permissions';

import { COPY } from './copy.js';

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

/** Returns the text of the role badge. A viewer shows as Read-only. Each other role shows its label. */
export function badgeLabel(role) {
  return role === 'viewer' ? COPY.viewerBadge : roleLabel(role);
}

/** Returns the members by role first, then by name and then by address, each with no regard to case. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** The longest name that shows in full, in characters. */
const NAME_LIMIT = 28;

/** Returns a name for the table. A name of more than 28 characters shows as its first 27 characters and an ellipsis. */
export function displayName(name) {
  const characters = Array.from(name);
  return characters.length > NAME_LIMIT ? `${characters.slice(0, NAME_LIMIT - 1).join('')}…` : name;
}

/** The length of one minute, one hour and one day, in milliseconds. */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Returns the label of the last activity. No activity gives Never. An unreadable or future time gives Active now. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const elapsed = new Date(now).getTime() - new Date(lastActiveAt).getTime();
  if (Number.isNaN(elapsed) || elapsed < HOUR) return 'Active now';
  if (elapsed < DAY) return `${Math.floor(elapsed / HOUR)} h ago`;
  return `${Math.floor(elapsed / DAY)} d ago`;
}

/** Tells if the viewer can do the action on each member of a list. An empty list gives false. */
function canOnEach(viewer, action, members) {
  return members.length > 0 && members.every((member) => can(viewer, action, member));
}

/** Returns the label and the available actions of a selection. An id that names no member is ignored. */
export function bulkSummary(selection, members, viewer) {
  const chosen = new Set(selection);
  const selected = members.filter((member) => chosen.has(member.id));
  const count = selected.length;
  return {
    count,
    label: count === 1 ? '1 member selected' : `${count} members selected`,
    canChangeRole: canOnEach(viewer, 'member.changeRole', selected),
    canRemove: canOnEach(viewer, 'member.remove', selected),
  };
}
