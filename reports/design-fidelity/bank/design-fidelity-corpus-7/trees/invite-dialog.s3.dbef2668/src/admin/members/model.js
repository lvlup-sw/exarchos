/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { COPY } from './copy.js';

/** The number of milliseconds of one day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The number of days for which an invitation is valid. */
export const INVITATION_DAYS = 7;

/** The largest number of addresses that one form can hold. */
export const INVITE_LIMIT = 10;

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

/** Returns the addresses of a text in lower case and in the order of the input. Commas, semicolons and white space divide them, and a repeated address counts one time. */
export function parseEmails(text) {
  const addresses = String(text ?? '')
    .split(/[\s,;]+/)
    .filter((part) => part !== '')
    .map((part) => part.toLowerCase());
  return [...new Set(addresses)];
}

/** Returns the milliseconds that an invitation has left. The result is zero or less for an expired invitation. */
function timeLeft(invitation, now) {
  return new Date(invitation.sentAt).getTime() + INVITATION_DAYS * DAY_MS - new Date(now).getTime();
}

/** Tells if an invitation is expired. An invitation is expired at exactly seven days after it was sent. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the invitations that are not expired. */
function openInvitations(context, now) {
  return context.invitations.filter((invitation) => !isExpired(invitation, now));
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. The result is never below zero. */
export function seatsLeft(context, now) {
  return Math.max(0, context.seatLimit - context.members.length - openInvitations(context, now).length);
}

/** Returns the expiry text of an invitation. The number of days is the number of whole days left. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return COPY.expired;
  if (left < DAY_MS) return COPY.expiresToday;
  return COPY.expiresIn(Math.floor(left / DAY_MS));
}

/** Returns the error text of the first rule that the addresses break, or an empty text. The order of the rules is the order of the design. */
function inviteError(addresses, context, now) {
  if (addresses.length === 0) return COPY.errorNoAddress;
  const wrong = addresses.find((address) => !isEmail(address));
  if (wrong !== undefined) return COPY.errorNotAddress(wrong);
  if (addresses.length > INVITE_LIMIT) return COPY.errorTooMany(INVITE_LIMIT);
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(openInvitations(context, now).map((invitation) => normalizeEmail(invitation.email)));
  const taken = addresses.find((address) => members.has(address) || invited.has(address));
  if (taken !== undefined) return members.has(taken) ? COPY.errorMember(taken) : COPY.errorInvited(taken);
  const left = seatsLeft(context, now);
  return addresses.length > left ? COPY.errorSeats(left) : '';
}

/** Reads the form of the dialog. An accepted form gives one invitation for each address, and a refused form gives one error text. */
export function validateInvite(form, context, now) {
  const addresses = parseEmails(form.emails);
  const error = inviteError(addresses, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: addresses.map((email) => ({ email, role })) };
}
