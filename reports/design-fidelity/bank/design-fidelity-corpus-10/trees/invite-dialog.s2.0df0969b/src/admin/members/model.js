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

/** The number of milliseconds of one hour. */
const HOUR = 3600000;

/** The number of milliseconds of one day. */
const DAY = 24 * HOUR;

/** The number of days that an invitation is valid. */
const VALID_DAYS = 7;

/** The number of addresses that one form can hold. */
const MAX_ADDRESSES = 10;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. Each one is in lower case, and a repeated one counts at its first place. */
export function parseEmails(text) {
  const parts = String(text ?? '')
    .split(/[\s,;]+/)
    .map(normalizeEmail)
    .filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the number of milliseconds that an invitation has left. */
function timeLeft(invitation, now) {
  return new Date(invitation.sentAt).getTime() + VALID_DAYS * DAY - new Date(now).getTime();
}

/** Tells if an invitation has no time left. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the invitations that hold a seat. */
function openInvitations(context, now) {
  return context.invitations.filter((invitation) => !isExpired(invitation, now));
}

/** Returns the number of free seats. It is never below zero. */
export function seatsLeft(context, now) {
  const used = context.members.length + openInvitations(context, now).length;
  return Math.max(0, context.seatLimit - used);
}

/** Returns the text of the expiry of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY) return 'Expires today';
  const days = Math.floor(left / DAY);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error text for a number of free seats that is too small. */
function seatsError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the first error of a list of addresses, or an empty text. */
function firstError(emails, context, now) {
  if (emails.length === 0) return 'Enter at least one email address.';
  const invalid = emails.find((email) => !isEmail(email));
  if (invalid !== undefined) return `${invalid} is not a valid email address.`;
  if (emails.length > MAX_ADDRESSES) return `You can invite ${MAX_ADDRESSES} people at a time.`;
  const known = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(openInvitations(context, now).map((invitation) => normalizeEmail(invitation.email)));
  const taken = emails.find((email) => known.has(email) || invited.has(email));
  if (taken !== undefined) return known.has(taken) ? `${taken} is already a member.` : `${taken} is already invited.`;
  const free = seatsLeft(context, now);
  return emails.length > free ? seatsError(free) : '';
}

/** Reads the form of the dialog. An accepted form gives one invitation for each address. A refused form gives one error. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const error = firstError(emails, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  return { ok: true, invitations: emails.map((email) => ({ email, role: form.role })) };
}
