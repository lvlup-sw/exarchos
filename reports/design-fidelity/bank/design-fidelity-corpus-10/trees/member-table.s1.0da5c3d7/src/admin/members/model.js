/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can } from '#permissions';

import { COPY } from './copy.js';

/** The label of each role, as the member export prints it. */
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** Returns the label of a role. An unknown role shows as it is stored. */
export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

/** Returns a stored role as words with capitals. It splits at underscores and hyphens. */
function readableRole(role) {
  return String(role)
    .split(/[_-]+/)
    .filter((word) => word !== '')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/** Returns the text of the badge of a role. The viewer role reads as read-only and a custom role reads as words. */
export function roleBadgeLabel(role) {
  if (role === 'viewer') return COPY.viewerBadge;
  return role in ROLE_LABELS ? ROLE_LABELS[role] : readableRole(role);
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

/** The place of each role in the order of the table. An unknown role comes after the last one. */
const TABLE_ORDER = ['owner', 'admin', 'member', 'viewer'];

/** The longest name that shows in full. */
const NAME_LIMIT = 28;

/** Returns the place of a role in the order of the table. */
function tableRank(role) {
  const index = TABLE_ORDER.indexOf(role);
  return index === -1 ? TABLE_ORDER.length : index;
}

/** Returns the members by role, then by name, then by address. Each text compares with no regard to case. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      tableRank(left.role) - tableRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()),
  );
}

/** Returns a name as the table shows it. A name of more than 28 characters keeps 27 and ends with an ellipsis. */
export function displayName(name) {
  const characters = Array.from(String(name));
  return characters.length > NAME_LIMIT ? `${characters.slice(0, NAME_LIMIT - 1).join('')}\u2026` : String(name);
}

/** Returns the text of the last activity. A time in the future counts as now. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const then = new Date(lastActiveAt).getTime();
  if (Number.isNaN(then)) return 'Never';
  const minutes = Math.floor((new Date(now).getTime() - then) / 60000);
  if (minutes < 60) return 'Active now';
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

/** Returns the label of a selection of members. */
function selectionLabel(count) {
  return count === 1 ? '1 member selected' : `${count} members selected`;
}

/** Returns the count, the label and the available actions of a selection. An id that names no member does not count. */
export function bulkSummary(selection, members, viewer) {
  const chosen = new Set(selection);
  const selected = members.filter((member) => chosen.has(member.id));
  const allowed = (action) => selected.length > 0 && selected.every((member) => can(viewer, action, member));
  return {
    count: selected.length,
    label: selectionLabel(selected.length),
    canChangeRole: allowed('member.changeRole'),
    canRemove: allowed('member.remove'),
  };
}
