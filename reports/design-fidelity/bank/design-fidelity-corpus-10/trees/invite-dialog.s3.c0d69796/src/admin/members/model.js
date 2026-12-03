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
const DAY_MS = 24 * 60 * 60 * 1000;

/** The number of days that an invitation is valid. */
const INVITATION_DAYS = 7;

/** The most addresses that one form holds. */
export const MAX_ADDRESSES = 10;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. Each address is in lower case, and a repeated address counts at its first place. */
export function parseEmails(text) {
  const parts = String(text ?? '')
    .split(/[,;\s]+/)
    .map(normalizeEmail)
    .filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the milliseconds that an invitation stays valid. A value of zero or less means that it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITATION_DAYS * DAY_MS - Date.parse(now);
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the invitations that are not expired. */
export function openInvitations(invitations, now) {
  return invitations.filter((invitation) => !isExpired(invitation, now));
}

/** Returns the number of free seats. A member and an open invitation each hold one seat, and the number is never below zero. */
export function seatsLeft(context, now) {
  const used = context.members.length + openInvitations(context.invitations, now).length;
  return Math.max(0, context.seatLimit - used);
}

/** Returns the text of the expiry of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error text for a form that holds more addresses than there are free seats. */
function seatError(left) {
  if (left === 0) return 'No seats left.';
  return left === 1 ? 'Only 1 seat left.' : `Only ${left} seats left.`;
}

/** Returns the first error of the form, in the order of the rules, or an empty text for an accepted form. */
function firstError(emails, context, now) {
  if (emails.length === 0) return 'Enter at least one email address.';
  const invalid = emails.find((email) => !isEmail(email));
  if (invalid !== undefined) return `${invalid} is not a valid email address.`;
  if (emails.length > MAX_ADDRESSES) return `You can invite ${MAX_ADDRESSES} people at a time.`;
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(openInvitations(context.invitations, now).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  const left = seatsLeft(context, now);
  return emails.length > left ? seatError(left) : '';
}

/** Reads the form of the dialog. An accepted form gives the invitations, and a refused form gives one error. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const error = firstError(emails, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
