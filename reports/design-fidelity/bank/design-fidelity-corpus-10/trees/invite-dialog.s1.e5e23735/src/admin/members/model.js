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
export const MAX_ADDRESSES = 10;

/** The time that an invitation is valid, in milliseconds. */
const DAY = 24 * 60 * 60 * 1000;
const VALID_FOR = 7 * DAY;

/** Returns the addresses of a text in lower case. Each address counts one time, at its first place. */
export function parseEmails(text) {
  const found = String(text ?? '').split(/[\s,;]+/).map(normalizeEmail).filter((part) => part !== '');
  return [...new Set(found)];
}

/** Returns the time that an invitation has left, in milliseconds. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + VALID_FOR - Date.parse(now);
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. A member and a pending invitation hold one seat each. */
export function seatsLeft(context, now) {
  const pending = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - pending);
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
function seatError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Reads the form of the dialog. The first error that applies is the only one given. */
export function validateInvite(form, context, now) {
  const refuse = (emails) => ({ ok: false, errors: { emails } });
  const emails = parseEmails(form.emails);
  if (emails.length === 0) return refuse('Enter at least one email address.');
  const bad = emails.find((email) => !isEmail(email));
  if (bad !== undefined) return refuse(`${bad} is not a valid email address.`);
  if (emails.length > MAX_ADDRESSES) return refuse('You can invite 10 people at a time.');
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return refuse(`${email} is already a member.`);
    if (invited.has(email)) return refuse(`${email} is already invited.`);
  }
  const free = seatsLeft(context, now);
  if (emails.length > free) return refuse(seatError(free));
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
