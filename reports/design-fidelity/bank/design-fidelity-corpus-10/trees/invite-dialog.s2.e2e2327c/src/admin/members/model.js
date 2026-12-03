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
const INVITATION_DAYS = 7;

/** The most addresses that one form holds. */
export const MAX_ADDRESSES = 10;

/** The length of one day in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Reads the text of the address field. Commas, semicolons and white space divide it. The result has no repeat and keeps the order. */
export function parseEmails(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).map(normalizeEmail).filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the time in milliseconds that an invitation has left. A value of zero or less means it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITATION_DAYS * DAY_MS - Date.parse(now);
}

/** Tells if an invitation is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. A member and an invitation that is not expired each hold one seat. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the text of the expiry of an invitation. The days left round down. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error text for too few free seats. */
function seatsError(free) {
  if (free <= 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the error of the first address that the team has already, or an empty text. */
function duplicateError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  return '';
}

/** Tests the form of the dialog. The first rule that the form breaks gives the error. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const refuse = (emailsError) => ({ ok: false, errors: { emails: emailsError } });
  if (emails.length === 0) return refuse('Enter at least one email address.');
  const invalid = emails.find((email) => !isEmail(email));
  if (invalid !== undefined) return refuse(`${invalid} is not a valid email address.`);
  if (emails.length > MAX_ADDRESSES) return refuse(`You can invite ${MAX_ADDRESSES} people at a time.`);
  const duplicate = duplicateError(emails, context, now);
  if (duplicate !== '') return refuse(duplicate);
  const free = seatsLeft(context, now);
  if (emails.length > free) return refuse(seatsError(free));
  return { ok: true, invitations: emails.map((email) => ({ email, role: form.role })) };
}
