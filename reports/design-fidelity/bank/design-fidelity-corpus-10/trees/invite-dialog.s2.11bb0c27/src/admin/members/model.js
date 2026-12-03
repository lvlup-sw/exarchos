/** The rules of the members screen as plain functions. This module returns data and no markup. */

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

/** The number of addresses that one form holds at most. */
export const MAX_ADDRESSES = 10;

/** The time that an invitation is valid, in milliseconds. */
const VALID_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day, in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. An address that repeats counts one time. */
export function parseEmails(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).map(normalizeEmail).filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the time that an invitation has left, in milliseconds. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + VALID_MS - Date.parse(now);
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. A member and an invitation that is not expired hold one seat each. */
export function seatsLeft(context, now) {
  const active = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - active);
}

/** Returns the text of the expiry of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error for the seats, or an empty text when the addresses fit. */
function seatError(count, free) {
  if (count <= free) return '';
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the error of the first address that a member or an open invitation has, or an empty text. */
function knownError(addresses, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const address of addresses) {
    if (members.has(address)) return `${address} is already a member.`;
    if (invited.has(address)) return `${address} is already invited.`;
  }
  return '';
}

/** Returns the first error that applies to a form, or an empty text. */
function firstError(addresses, context, now) {
  if (addresses.length === 0) return 'Enter at least one email address.';
  const bad = addresses.find((address) => !isEmail(address));
  if (bad !== undefined) return `${bad} is not a valid email address.`;
  if (addresses.length > MAX_ADDRESSES) return 'You can invite 10 people at a time.';
  return knownError(addresses, context, now) || seatError(addresses.length, seatsLeft(context, now));
}

/** Reads the form of the dialog. An accepted form gives the invitations, and a refused form gives one error text. */
export function validateInvite(form, context, now) {
  const addresses = parseEmails(form.emails);
  const error = firstError(addresses, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: addresses.map((email) => ({ email, role })) };
}
