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
export const MAX_INVITES = 10;

/** The time that an invitation is valid, in milliseconds. */
const INVITATION_LIFETIME = 7 * 24 * 60 * 60 * 1000;

/** The length of one day, in milliseconds. */
const DAY = 24 * 60 * 60 * 1000;

/** Returns the addresses of a text in lower case and in input order. Each address counts one time, at its first place. */
export function parseEmails(text) {
  const parts = String(text ?? '')
    .split(/[\s,;]+/)
    .filter((part) => part !== '')
    .map(normalizeEmail);
  return [...new Set(parts)];
}

/** Returns the time left of an invitation in milliseconds. A value of zero or less means that it is expired. */
function timeLeft(invitation, now) {
  return new Date(invitation.sentAt).getTime() + INVITATION_LIFETIME - new Date(now).getTime();
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. It is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the text of the expiry of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY) return 'Expires today';
  const days = Math.floor(left / DAY);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error text for too few free seats. */
function seatsError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the first error of a list of addresses, or an empty text. */
function firstError(emails, context, now) {
  if (emails.length === 0) return 'Enter at least one email address.';
  const invalid = emails.find((email) => !isEmail(email));
  if (invalid !== undefined) return `${invalid} is not a valid email address.`;
  if (emails.length > MAX_INVITES) return `You can invite ${MAX_INVITES} people at a time.`;
  const free = seatsLeft(context, now);
  if (emails.length > free) return seatsError(free);
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  const member = emails.find((email) => members.has(email));
  const pending = emails.find((email) => invited.has(email));
  const first = emails.find((email) => email === member || email === pending);
  if (first === undefined) return '';
  return first === member ? `${first} is already a member.` : `${first} is already invited.`;
}

/** Reads the form of the dialog. An accepted form gives the invitations, and a refused form gives one error. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const error = firstError(emails, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  return { ok: true, invitations: emails.map((email) => ({ email, role: form.role ?? 'member' })) };
}
