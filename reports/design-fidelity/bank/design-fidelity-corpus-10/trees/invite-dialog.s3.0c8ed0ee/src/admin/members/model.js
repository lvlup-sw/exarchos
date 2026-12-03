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

/** The number of milliseconds in one day. */
const DAY_MS = 86400000;

/** The number of days for which an invitation is valid. */
const INVITE_DAYS = 7;

/** The most addresses that one form holds. */
const MAX_ADDRESSES = 10;

/** Returns the addresses of a text in lower case, in the order of the input, with each address once. */
export function parseEmails(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).map(normalizeEmail).filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the time left of an invitation in milliseconds. A value of zero or less means it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITE_DAYS * DAY_MS - Date.parse(now);
}

/** Tells if an invitation is expired. An invitation of exactly seven days is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. A member and an open invitation each hold one seat, and the result is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the text of the expiry of an invitation. The days left are rounded down. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error of the first address that a member or an open invitation holds, or an empty text. */
function knownAddressError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  return '';
}

/** Returns the error of a form for seats, or an empty text. */
function seatError(count, context, now) {
  const left = seatsLeft(context, now);
  if (count <= left) return '';
  if (left === 0) return 'No seats left.';
  return left === 1 ? 'Only 1 seat left.' : `Only ${left} seats left.`;
}

/** Reads the form of the dialog. A refused form gives the first error that applies. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const refuse = (error) => ({ ok: false, errors: { emails: error } });
  if (emails.length === 0) return refuse('Enter at least one email address.');
  const bad = emails.find((email) => !isEmail(email));
  if (bad !== undefined) return refuse(`${bad} is not a valid email address.`);
  if (emails.length > MAX_ADDRESSES) return refuse(`You can invite ${MAX_ADDRESSES} people at a time.`);
  const known = knownAddressError(emails, context, now);
  if (known !== '') return refuse(known);
  const seats = seatError(emails.length, context, now);
  if (seats !== '') return refuse(seats);
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
