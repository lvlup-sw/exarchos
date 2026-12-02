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

/** The time that an invitation stays valid after it was sent: seven days. */
export const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The most addresses that one form can invite. */
export const MAX_INVITES = 10;

/** Returns the time that is left before the invitation expires. Zero or less means that it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITATION_LIFETIME_MS - Date.parse(now);
}

/** Tells if an invitation is expired. At exactly seven days after it was sent, it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the texts of the address field. Commas, semicolons and white space divide them. */
function splitEmails(text) {
  return String(text ?? '').split(/[\s,;]+/).filter((part) => part !== '');
}

/** Returns the addresses of the address field in lower case. An address that occurs again counts one time, at its first place. */
export function parseEmails(text) {
  return [...new Set(splitEmails(text).map(normalizeEmail))];
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. The number is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the expiry text of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error text for too few free seats. */
function seatsError(seats) {
  if (seats === 0) return 'No seats left.';
  return seats === 1 ? 'Only 1 seat left.' : `Only ${seats} seats left.`;
}

/** Returns the error text for the first address that the team has already, or an empty text. Expired invitations do not count. */
function takenError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  return '';
}

/** Returns the first error of the form, or an empty text. The order of the tests is the order of the design review decision. */
function firstError(form, context, now) {
  const texts = splitEmails(form.emails);
  if (texts.length === 0) return 'Enter at least one email address.';
  const invalid = texts.find((text) => !isEmail(normalizeEmail(text)));
  if (invalid !== undefined) return `${invalid} is not a valid email address.`;
  const emails = parseEmails(form.emails);
  if (emails.length > MAX_INVITES) return `You can invite ${MAX_INVITES} people at a time.`;
  const seats = seatsLeft(context, now);
  if (emails.length > seats) return seatsError(seats);
  return takenError(emails, context, now);
}

/** Reads the form of the invitation dialog. An accepted form gives one invitation for each address, in the order of the input. A refused form gives one error. */
export function validateInvite(form, context, now) {
  const error = firstError(form, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: parseEmails(form.emails).map((email) => ({ email, role })) };
}
