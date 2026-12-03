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

/** The number of days that an invitation is valid. */
const VALID_DAYS = 7;

/** The number of milliseconds in one hour and in one day. */
const HOUR_MS = 3600000;
const DAY_MS = 24 * HOUR_MS;

/** The most addresses that one form holds. */
export const MAX_ADDRESSES = 10;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. Each address is in lower case and occurs once, at its first place. */
export function parseEmails(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).map(normalizeEmail).filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the milliseconds that an invitation has left. A value of zero or less means that it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + VALID_DAYS * DAY_MS - Date.parse(now);
}

/** Tells if an invitation is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns how many seats are free. A member and an invitation that is not expired each hold one seat. The result is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the text of the time that an invitation has left. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error of a form with too few free seats. */
function seatError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the first error of the addresses, or an empty text. The order of the tests is the order of the design. */
function firstError(emails, context, now) {
  if (emails.length === 0) return 'Enter at least one email address.';
  const bad = emails.find((email) => !isEmail(email));
  if (bad !== undefined) return `${bad} is not a valid email address.`;
  if (emails.length > MAX_ADDRESSES) return `You can invite ${MAX_ADDRESSES} people at a time.`;
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  const free = seatsLeft(context, now);
  return emails.length > free ? seatError(free) : '';
}

/** Reads the form of the dialog. An accepted form gives one invitation for each address. A refused form gives one error text. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const error = firstError(emails, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
