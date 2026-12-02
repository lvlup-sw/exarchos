/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { COPY } from './copy.js';

/** The time in milliseconds of one day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The number of days that an invitation is valid from the time it was sent. */
export const INVITATION_DAYS = 7;

/** The highest number of addresses in one form. */
export const MAX_INVITES = 10;

/** The characters that divide the addresses of the address field: commas, semicolons and white space. */
const SEPARATORS = /[\s,;]+/;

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

/** Returns the texts of the address field as the person typed them, in the order of the input. */
function splitEmails(text) {
  return String(text ?? '').split(SEPARATORS).filter((part) => part !== '');
}

/** Returns the addresses of the address field in lower case. An address that occurs again counts only at its first place. */
export function parseEmails(text) {
  return [...new Set(splitEmails(text).map(normalizeEmail))];
}

/** Returns a time as milliseconds. The time is an ISO text, a Date or a number. */
function timeOf(value) {
  return value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
}

/** Returns the milliseconds that an invitation has left. At exactly seven days after it was sent, it has none. */
function timeLeft(invitation, now) {
  return timeOf(invitation.sentAt) + INVITATION_DAYS * DAY_MS - timeOf(now);
}

/** Tells if an invitation is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. The number is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the text of the expiry of an invitation. The number of days left is rounded down. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return COPY.expired;
  if (left < DAY_MS) return COPY.expiresToday;
  return COPY.expiresInDays(Math.floor(left / DAY_MS));
}

/** Returns the error of the first address that belongs to a member or to an invitation that is not expired, or an empty text. */
function knownAddressError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return COPY.errorMember(email);
    if (invited.has(email)) return COPY.errorInvited(email);
  }
  return '';
}

/**
 * Reads the form of the invitation dialog and returns the invitations or the first error.
 * The rules apply in this order: no address, a text that is no address, too many addresses, a known address, too few free seats.
 * The error of a text that is no address names the text as the person typed it.
 */
export function validateInvite(form, context, now) {
  const texts = splitEmails(form.emails);
  if (texts.length === 0) return { ok: false, errors: { emails: COPY.errorEmpty } };
  const invalid = texts.find((text) => !isEmail(normalizeEmail(text)));
  if (invalid !== undefined) return { ok: false, errors: { emails: COPY.errorInvalid(invalid) } };
  const emails = parseEmails(form.emails);
  if (emails.length > MAX_INVITES) return { ok: false, errors: { emails: COPY.errorTooMany(MAX_INVITES) } };
  const known = knownAddressError(emails, context, now);
  if (known !== '') return { ok: false, errors: { emails: known } };
  const free = seatsLeft(context, now);
  if (emails.length > free) return { ok: false, errors: { emails: COPY.errorSeats(free) } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
