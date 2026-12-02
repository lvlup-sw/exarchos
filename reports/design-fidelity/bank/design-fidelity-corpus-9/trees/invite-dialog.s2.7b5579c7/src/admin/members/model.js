/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { COPY } from './copy.js';

/** The number of addresses that one form holds at most. */
export const INVITE_LIMIT = 10;

/** One day in milliseconds. */
const DAY = 24 * 60 * 60 * 1000;

/** The time for which an invitation is valid, in milliseconds. */
const VALID_FOR = 7 * DAY;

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

/** Returns the addresses of a text, in the order of the input. Commas, semicolons and white space divide them. Each address is in lower case and occurs one time. */
export function parseEmails(text) {
  const emails = String(text ?? '')
    .toLowerCase()
    .split(/[\s,;]+/)
    .filter((email) => email !== '');
  return [...new Set(emails)];
}

/** Returns the time that an invitation has left, in milliseconds. An invitation with no time left gives zero or less. */
function timeLeft(invitation, now) {
  return new Date(invitation.sentAt).getTime() + VALID_FOR - new Date(now).getTime();
}

/** Tells if an invitation is expired. An invitation is expired at exactly seven days after it was sent. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. The number is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now));
  return Math.max(0, context.seatLimit - context.members.length - open.length);
}

/** Returns the text of the expiry of an invitation. The number of days is the number of whole days left. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return COPY.expired;
  if (left < DAY) return COPY.expiresToday;
  return COPY.expiresIn(Math.floor(left / DAY));
}

/** Returns the error of the first address that a member or an open invitation has. A list with no such address gives `undefined`. */
function takenError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now));
  const invited = new Set(open.map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return COPY.errorMember(email);
    if (invited.has(email)) return COPY.errorInvited(email);
  }
  return undefined;
}

/** Returns the error of the first rule that the addresses break, in the order of the design. A list that breaks no rule gives `undefined`. */
function inviteError(emails, context, now) {
  if (emails.length === 0) return COPY.errorNoAddress;
  const wrong = emails.find((email) => !isEmail(email));
  if (wrong !== undefined) return COPY.errorNotAddress(wrong);
  if (emails.length > INVITE_LIMIT) return COPY.errorTooMany(INVITE_LIMIT);
  const taken = takenError(emails, context, now);
  if (taken !== undefined) return taken;
  const left = seatsLeft(context, now);
  return emails.length > left ? COPY.errorSeats(left) : undefined;
}

/** Reads the form of the dialog. An accepted form gives one invitation for each address, and a refused form gives one error text. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const error = inviteError(emails, context, now);
  if (error !== undefined) return { ok: false, errors: { emails: error } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
