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

/** The number of seats that a team may fill with one form. */
export const MAX_INVITES = 10;

/** The time that an invitation is valid, in milliseconds. */
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day, in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns the time that an invitation has left, in milliseconds. */
function timeLeft(invitation, now) {
  return new Date(invitation.sentAt).getTime() + WEEK_MS - new Date(now).getTime();
}

/** Tells if an invitation has no time left. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the addresses of a text, in lower case and in the order of the input. An address that repeats counts one time. */
export function parseEmails(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).map(normalizeEmail).filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the number of free seats. A member and an invitation that is not expired hold one seat each. */
export function seatsLeft(context, now) {
  const live = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - live);
}

/** Returns the text of the time that an invitation has left. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error of the first address that the team has already, or an empty text. */
function knownAddressError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  return '';
}

/** Returns the text of the seat error. */
function seatError(left) {
  if (left === 0) return 'No seats left.';
  return left === 1 ? 'Only 1 seat left.' : `Only ${left} seats left.`;
}

/** Checks the form of the dialog. A refused form gives one error, the first one that applies. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const refuse = (text) => ({ ok: false, errors: { emails: text } });
  if (emails.length === 0) return refuse('Enter at least one email address.');
  const bad = emails.find((email) => !isEmail(email));
  if (bad !== undefined) return refuse(`${bad} is not a valid email address.`);
  if (emails.length > MAX_INVITES) return refuse(`You can invite ${MAX_INVITES} people at a time.`);
  const known = knownAddressError(emails, context, now);
  if (known !== '') return refuse(known);
  const left = seatsLeft(context, now);
  if (emails.length > left) return refuse(seatError(left));
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
