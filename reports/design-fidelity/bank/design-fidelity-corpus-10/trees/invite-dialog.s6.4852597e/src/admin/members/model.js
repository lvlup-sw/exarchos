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

/** The number of seats that one invitation round can use at most. */
export const MAX_INVITES = 10;

/** The time an invitation stays valid, in milliseconds. */
const VALID_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day, in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns the milliseconds that an invitation has left. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + VALID_MS - Date.parse(now);
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the addresses of a text, in lower case, with no repeat, in the order of the input. */
export function parseEmails(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).map(normalizeEmail).filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the open invitations that are not expired. */
function openInvitations(context, now) {
  return context.invitations.filter((invitation) => !isExpired(invitation, now));
}

/** Returns the number of free seats. It is never below zero, and an expired invitation holds no seat. */
export function seatsLeft(context, now) {
  return Math.max(0, context.seatLimit - context.members.length - openInvitations(context, now).length);
}

/** Returns the expiry text of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the text of the seat error for a number of free seats. */
function seatError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the first error that applies to a form, or an empty text. */
function firstError(emails, context, now) {
  if (emails.length === 0) return 'Enter at least one email address.';
  const bad = emails.find((email) => !isEmail(email));
  if (bad !== undefined) return `${bad} is not a valid email address.`;
  if (emails.length > MAX_INVITES) return `You can invite ${MAX_INVITES} people at a time.`;
  for (const email of emails) {
    if (context.members.some((member) => normalizeEmail(member.email) === email)) return `${email} is already a member.`;
    if (openInvitations(context, now).some((invitation) => normalizeEmail(invitation.email) === email)) return `${email} is already invited.`;
  }
  const free = seatsLeft(context, now);
  return emails.length > free ? seatError(free) : '';
}

/** Reads the form of the invitation dialog. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const error = firstError(emails, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  return { ok: true, invitations: emails.map((email) => ({ email, role: form.role })) };
}
