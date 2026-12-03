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

/** The number of hours that one day has. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** An invitation is valid for seven days from the time it was sent. */
const VALID_MS = 7 * DAY_MS;

/** The most addresses that one form can hold. */
export const MAX_ADDRESSES = 10;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. Each one is in lower case and counts once, at its first place. */
export function parseEmails(text) {
  const pieces = String(text ?? '')
    .split(/[\s,;]+/)
    .map(normalizeEmail)
    .filter((piece) => piece !== '');
  return [...new Set(pieces)];
}

/** Returns the time that an invitation has left, in milliseconds. */
function timeLeft(invitation, now) {
  return new Date(invitation.sentAt).getTime() + VALID_MS - new Date(now).getTime();
}

/** Tells if an invitation has no time left. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. A member and an invitation that is not expired each hold one seat. The result is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the expiry text of an invitation. A part of a day counts as a whole day. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.ceil(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the text of the error for too few free seats. */
function seatError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the error of a list of addresses, or an empty text when the list is fine. */
function emailsError(emails, context, now) {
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

/** Reads the form of the dialog. An accepted form gives one invitation for each address. A refused form gives one error. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const error = emailsError(emails, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
