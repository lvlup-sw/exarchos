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

/** The number of milliseconds in one hour. */
const HOUR = 3600 * 1000;

/** The number of hours that an invitation is valid. */
const VALID_HOURS = 7 * 24;

/** The most addresses that one form can hold. */
export const MAX_INVITES = 10;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. An address that occurs again is left out. */
export function parseEmails(text) {
  const found = String(text ?? '')
    .split(/[\s,;]+/)
    .map(normalizeEmail)
    .filter((part) => part !== '');
  return [...new Set(found)];
}

/** Returns the hours that an invitation has left. A value of zero or less means that it is expired. */
function hoursLeft(invitation, now) {
  const end = new Date(invitation.sentAt).getTime() + VALID_HOURS * HOUR;
  return (end - new Date(now).getTime()) / HOUR;
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return hoursLeft(invitation, now) <= 0;
}

/** Returns the invitations that are not expired. */
function openInvitations(context, now) {
  return context.invitations.filter((invitation) => !isExpired(invitation, now));
}

/** Returns the number of free seats. A member and an open invitation each hold one seat. The number is never below zero. */
export function seatsLeft(context, now) {
  const used = context.members.length + openInvitations(context, now).length;
  return Math.max(0, context.seatLimit - used);
}

/** Returns the text of the expiry of an invitation. */
export function expiryLabel(invitation, now) {
  const hours = hoursLeft(invitation, now);
  if (hours <= 0) return 'Expired';
  if (hours < 24) return 'Expires today';
  const days = Math.ceil(hours / 24);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the text of the seat error. */
function seatError(free) {
  if (free === 0) return 'No seats left.';
  return `Only ${free} ${free === 1 ? 'seat' : 'seats'} left.`;
}

/** Returns the first error of a list of addresses, or an empty text. */
function firstError(emails, context, now) {
  if (emails.length === 0) return 'Enter at least one email address.';
  const bad = emails.find((email) => !isEmail(email));
  if (bad !== undefined) return `${bad} is not a valid email address.`;
  if (emails.length > MAX_INVITES) return `You can invite ${MAX_INVITES} people at a time.`;
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(openInvitations(context, now).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  const free = seatsLeft(context, now);
  return emails.length > free ? seatError(free) : '';
}

/** Checks the form of the dialog. An accepted form gives one invitation for each address. A refused form gives one error. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const error = firstError(emails, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  return { ok: true, invitations: emails.map((email) => ({ email, role: form.role })) };
}
