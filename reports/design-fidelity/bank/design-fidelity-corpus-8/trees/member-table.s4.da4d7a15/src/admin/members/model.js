/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { can, roleRank } from '#permissions';

import { COPY } from './copy.js';

/** The label of each role, as the member export prints it. */
export const ROLE_LABELS = { owner: 'Owner', admin: 'Admin', member: 'Member', viewer: 'Viewer' };

/** Returns the label of a role. An unknown role shows as it is stored. */
export function roleLabel(role) {
  return ROLE_LABELS[role] ?? role;
}

/** The label of each role on the badge of the member table. It differs from the export label only for the viewer. */
export const BADGE_LABELS = { ...ROLE_LABELS, viewer: 'Read-only' };

/** Returns the badge label of a role. An unknown role shows as it is stored. */
export function badgeLabel(role) {
  return BADGE_LABELS[role] ?? role;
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

/** Returns the members in the order of the table: by role rank, then by name with no regard to case, then by address. */
export function orderMembers(members) {
  return [...members].sort(
    (left, right) =>
      roleRank(left.role) - roleRank(right.role) ||
      compareText(left.name.toLowerCase(), right.name.toLowerCase()) ||
      compareText(left.email.toLowerCase(), right.email.toLowerCase()) ||
      compareText(left.email, right.email),
  );
}

/** The longest name that shows in full, in user-visible characters. */
const NAME_LIMIT = 28;

/** Splits a text into user-visible characters. */
function characters(text) {
  return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (part) => part.segment);
}

/** Returns the name to show. A name of more than 28 characters shows as its first 27 characters and an ellipsis. */
export function displayName(name) {
  const parts = characters(String(name));
  if (parts.length <= NAME_LIMIT) return String(name);
  return `${parts.slice(0, NAME_LIMIT - 1).join('')}…`;
}

/** The length of one hour and of one day in milliseconds. */
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Returns the label of the last activity. A time later than `now` counts as active now. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined || lastActiveAt === '') return COPY.never;
  const elapsed = Date.parse(now) - Date.parse(lastActiveAt);
  if (Number.isNaN(elapsed)) return COPY.never;
  if (elapsed < HOUR) return COPY.activeNow;
  if (elapsed < DAY) return COPY.hoursAgo(Math.floor(elapsed / HOUR));
  return COPY.daysAgo(Math.floor(elapsed / DAY));
}

/** Returns the members that the selection names. An id that names no member does not count. */
export function selectedMembers(selection, members) {
  const wanted = new Set(selection);
  return members.filter((member) => wanted.has(member.id));
}

/** Returns the summary of the selection: the count, its label and the bulk actions that the viewer can do on each selected member. */
export function bulkSummary(selection, members, viewer) {
  const selected = selectedMembers(selection, members);
  const count = selected.length;
  const allowed = (action) => count > 0 && selected.every((member) => can(viewer, action, member));
  return {
    count,
    label: count === 1 ? COPY.selectedOne : COPY.selectedMany(count),
    canChangeRole: allowed('member.changeRole'),
    canRemove: allowed('member.remove'),
  };
}
