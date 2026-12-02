/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { COPY } from './copy.js';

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

/** The most addresses that one form can hold. */
export const MAX_INVITES = 10;

/** The time that an invitation is valid, in milliseconds. */
const INVITATION_LIFETIME = 7 * 24 * 60 * 60 * 1000;

/** The length of one day, in milliseconds. */
const DAY = 24 * 60 * 60 * 1000;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. Each address is in lower case and counts one time, at its first place. */
export function parseEmails(text) {
  const parts = String(text ?? '')
    .split(/[\s,;]+/)
    .map(normalizeEmail)
    .filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the time left of an invitation in milliseconds. A negative or zero value means that it is expired. */
function timeLeft(invitation, now) {
  return new Date(invitation.sentAt).getTime() + INVITATION_LIFETIME - new Date(now).getTime();
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. Each member and each invitation holds one seat. The number is never below zero. */
export function seatsLeft(context, now) {
  return Math.max(0, context.seatLimit - context.members.length - context.invitations.length);
}

/** Returns the text of the expiry of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return COPY.expired;
  if (left < DAY) return COPY.expiresToday;
  const days = Math.floor(left / DAY);
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Returns the error text for too few free seats. */
function seatsError(free) {
  if (free === 0) return COPY.seatsFull;
  return `Only ${free} ${free === 1 ? 'seat' : 'seats'} left.`;
}

/** Returns the error text for the first address that the team has already, or an empty text. */
function knownError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  return '';
}

/** Reads the form of the dialog. An accepted form gives one invitation for each address. A refused form gives one error. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const refuse = (emailsError) => ({ ok: false, errors: { emails: emailsError } });
  if (emails.length === 0) return refuse(COPY.errorNone);
  const bad = emails.find((email) => !isEmail(email));
  if (bad !== undefined) return refuse(`${bad} is not a valid email address.`);
  if (emails.length > MAX_INVITES) return refuse(COPY.errorLimit);
  const free = seatsLeft(context, now);
  if (emails.length > free) return refuse(seatsError(free));
  const known = knownError(emails, context, now);
  if (known !== '') return refuse(known);
  return { ok: true, invitations: emails.map((email) => ({ email, role: form.role ?? 'member' })) };
}
