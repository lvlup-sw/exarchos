/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { assignableRoles } from '#permissions';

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

/** The most addresses that one form holds. */
export const MAX_ADDRESSES = 10;

/** The time that an invitation is valid, in milliseconds. */
const VALID_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day, in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. Each one is in lower case and counts one time, at its first place. */
export function parseEmails(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).map(normalizeEmail).filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the milliseconds that an invitation has left. */
function timeLeft(invitation, now) {
  return new Date(invitation.sentAt).getTime() + VALID_MS - new Date(now).getTime();
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the free seats. A member and an invitation that is not expired each take one seat. The result is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the text of the expiry of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return COPY.expired;
  if (left < DAY_MS) return COPY.expiresToday;
  const days = Math.floor(left / DAY_MS);
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Returns the role to give. A role that is missing, unknown or not allowed for the viewer becomes `member`, or the first allowed role. */
export function chooseRole(role, viewer) {
  const allowed = viewer === undefined ? Object.keys(ROLE_LABELS) : assignableRoles(viewer);
  if (allowed.includes(role)) return role;
  return allowed.includes('member') ? 'member' : (allowed[0] ?? 'member');
}

/** Refuses a form with no address. */
export function noAddressRule(emails) {
  return emails.length === 0 ? COPY.errorNone : undefined;
}

/** Refuses a text that is no address. */
export function invalidAddressRule(emails) {
  const invalid = emails.find((email) => !isEmail(email));
  return invalid === undefined ? undefined : `${invalid} is not a valid email address.`;
}

/** Refuses a form with more addresses than one form holds. */
export function tooManyRule(emails) {
  return emails.length > MAX_ADDRESSES ? COPY.errorTooMany : undefined;
}

/** Refuses a form with more addresses than free seats. The free seats come from `seatsLeft`. */
export function seatsRule(emails, context, now) {
  const free = seatsLeft(context, now);
  if (emails.length <= free) return undefined;
  if (free === 0) return `${COPY.noSeats}.`;
  return `Only ${free} ${free === 1 ? 'seat' : 'seats'} left.`;
}

/** Refuses an address that the team has already, as a member or as an open invitation. */
export function duplicateRule(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  return undefined;
}

/** The rules of the invitation form, in the order of the design review. Each takes the addresses, the context and the time, and gives an error text or nothing. */
export const INVITE_RULES = [noAddressRule, invalidAddressRule, tooManyRule, seatsRule, duplicateRule];

/** Returns the error of the first rule that the addresses break, or an empty text. */
function emailsError(emails, context, now) {
  for (const rule of INVITE_RULES) {
    const error = rule(emails, context, now);
    if (error !== undefined) return error;
  }
  return '';
}

/** Reads the form of the dialog. An accepted form gives the invitations, and a refused form gives one error text. */
export function validateInvite(form, context, now, viewer) {
  const emails = parseEmails(form.emails);
  const error = emailsError(emails, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  const role = chooseRole(form.role, viewer);
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
