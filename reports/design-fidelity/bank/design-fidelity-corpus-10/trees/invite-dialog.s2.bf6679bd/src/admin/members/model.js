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

/** The number of addresses that one form can hold. */
export const MAX_ADDRESSES = 10;

/** The number of milliseconds in one hour. */
const HOUR = 3600 * 1000;

/** The number of milliseconds in one day. */
const DAY = 24 * HOUR;

/** The number of days that an invitation is valid. */
const VALID_DAYS = 7;

/** Returns the milliseconds that an invitation has left. A value of zero or less means it is expired. */
export function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + VALID_DAYS * DAY - Date.parse(now);
}

/** Tells if an invitation is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the addresses of a text, in lower case and in the order of the input. An address that repeats counts one time. */
export function parseEmails(text) {
  const parts = String(text ?? '')
    .split(/[\s,;]+/)
    .filter((part) => part !== '')
    .map(normalizeEmail);
  return [...new Set(parts)];
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the text of the expiry of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY) return 'Expires today';
  const days = Math.ceil(left / DAY);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the text of the seat error. */
function seatError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the first error of a form, or an empty text for a form that is allowed. */
function firstError(addresses, context, now) {
  if (addresses.length === 0) return 'Enter at least one email address.';
  const invalid = addresses.find((address) => !isEmail(address));
  if (invalid !== undefined) return `${invalid} is not a valid email address.`;
  if (addresses.length > MAX_ADDRESSES) return `You can invite ${MAX_ADDRESSES} people at a time.`;
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const address of addresses) {
    if (members.has(address)) return `${address} is already a member.`;
    if (invited.has(address)) return `${address} is already invited.`;
  }
  const free = seatsLeft(context, now);
  return addresses.length > free ? seatError(free) : '';
}

/** Reads the form of the dialog. An allowed form gives one invitation for each address. A refused form gives one error. */
export function validateInvite(form, context, now) {
  const addresses = parseEmails(form.emails);
  const error = firstError(addresses, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  return { ok: true, invitations: addresses.map((email) => ({ email, role: form.role })) };
}
