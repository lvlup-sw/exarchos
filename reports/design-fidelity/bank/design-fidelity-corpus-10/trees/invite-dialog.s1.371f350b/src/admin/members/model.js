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

/** The time that an invitation stays valid: seven days from the time it was sent. */
export const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The most addresses that one form invites. */
export const INVITE_LIMIT = 10;

/** The characters that divide the addresses of the address field: commas, semicolons and white space. */
const SEPARATORS = /[\s,;]+/;

/** Returns the texts of the address field as the person typed them, with no empty text. */
function splitEmails(text) {
  return String(text ?? '').split(SEPARATORS).filter((part) => part !== '');
}

/** Returns the addresses of the address field in lower case. A repeated address counts one time, at its first place. */
export function parseEmails(text) {
  return [...new Set(splitEmails(text).map(normalizeEmail))];
}

/** Returns the milliseconds that are left before the invitation expires. Zero or less means that it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITATION_LIFETIME_MS - Date.parse(now);
}

/** Tells if the invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. The result is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the expiry text of an invitation. The number of days is rounded down. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return COPY.expired;
  if (left < DAY_MS) return COPY.expiresToday;
  return COPY.expiresInDays(Math.floor(left / DAY_MS));
}

/** Returns the error of the first address that the team has already, or an empty text. Expired invitations do not count. */
function knownAddressError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return COPY.errorMember(email);
    if (invited.has(email)) return COPY.errorInvited(email);
  }
  return '';
}

/** Returns the first error of the form, or an empty text. The order of the tests is the order of the error table of the design. */
function firstError(form, context, now) {
  const texts = splitEmails(form.emails);
  if (texts.length === 0) return COPY.errorNoEmail;
  const invalid = texts.find((text) => !isEmail(normalizeEmail(text)));
  if (invalid !== undefined) return COPY.errorInvalid(invalid);
  const emails = parseEmails(form.emails);
  if (emails.length > INVITE_LIMIT) return COPY.errorTooMany(INVITE_LIMIT);
  const known = knownAddressError(emails, context, now);
  if (known !== '') return known;
  const left = seatsLeft(context, now);
  return emails.length > left ? COPY.errorSeats(left) : '';
}

/** Reads the form of the invitation dialog. An accepted form gives one invitation for each address in the order of the input. A refused form gives one error. */
export function validateInvite(form, context, now) {
  const error = firstError(form, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  const role = form.role || 'member';
  return { ok: true, invitations: parseEmails(form.emails).map((email) => ({ email, role })) };
}
