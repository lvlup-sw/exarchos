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

/** The longest name that shows in full. A longer name is cut. */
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

/** Returns a name as it shows in the table. A name of more than 28 characters keeps its first 27 and a dots character. */
export function displayName(name) {
  const letters = Array.from(name);
  return letters.length > NAME_LIMIT ? `${letters.slice(0, NAME_LIMIT - 1).join('')}\u2026` : name;
}

/** Returns the activity of a member as text. A missing `now` is the current time. */
export function lastActiveLabel(lastActiveAt, now) {
  if (lastActiveAt === null || lastActiveAt === undefined) return 'Never';
  const current = now === undefined || now === null ? Date.now() : new Date(now).getTime();
  const minutes = Math.floor((current - new Date(lastActiveAt).getTime()) / 60000);
  if (minutes < 60) return 'Active now';
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} d ago`;
}

/** Returns the label and the available actions of a selection. An id that names no member is ignored. */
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

/** Returns the state of the screen below its head and the data that state needs. The result holds no markup. */
export function membersScreen({ status = 'ready', members, query = '' }) {
  if (status === 'loading') return { state: 'loading' };
  if (status === 'error') return { state: 'error', query };
  const rows = orderMembers(filterMembers(members, query));
  const wanted = query.trim();
  if (rows.length === 0 && wanted !== '') return { state: 'no-match', wanted };
  if (rows.length === 0 && members.length === 0) return { state: 'empty' };
  return { state: 'table', rows };
}
