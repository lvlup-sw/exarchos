/** The rules of the members screen as plain functions. */
import { badge } from '#ui-kit';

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

/** The most addresses that one invitation form takes. */
const INVITE_LIMIT = 10;

/** The time that an invitation stays valid, in milliseconds: seven days. */
const DAY_MS = 86_400_000;
const VALID_MS = 7 * DAY_MS;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. Each one is in lower case and occurs one time. */
export function parseEmails(text) {
  const emails = new Set();
  for (const part of String(text).split(/[\s,;]+/)) {
    if (part !== '') emails.add(part.toLowerCase());
  }
  return [...emails];
}

/** Returns the time that an invitation has left at the given time, in milliseconds. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + VALID_MS - Date.parse(now);
}

/** Tells if an invitation is expired at the given time. It is expired from exactly seven days after its start. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the text of the expiry of an invitation: `Expired`, `Expires today` or the whole days that it has left. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Returns the badge of an expired invitation. */
export function expiredBadge() {
  return badge({ label: 'Expired', tone: 'danger' });
}

/** Returns the seats that are free. Each member and each invitation that is not expired holds one seat. */
export function seatsLeft(context, now) {
  const held = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - held);
}

/** Returns the error of the first address that the team has already, or null. */
function knownAddress(emails, context, now) {
  const members = new Set(context.members.map((member) => member.email.toLowerCase()));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => invitation.email.toLowerCase()));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  return null;
}

/** Returns the error of a list of addresses that the seats do not hold, or null. */
function seatError(count, seats) {
  if (count <= seats) return null;
  if (seats === 0) return 'No seats left.';
  return `Only ${seats} ${seats === 1 ? 'seat' : 'seats'} left.`;
}

/** Returns the first error of a list of addresses, in the fixed order of the rules, or null. */
function firstError(emails, context, now) {
  if (emails.length === 0) return 'Enter at least one email address.';
  const invalid = emails.find((email) => !isEmail(email));
  if (invalid !== undefined) return `${invalid} is not a valid email address.`;
  if (emails.length > INVITE_LIMIT) return 'You can invite 10 people at a time.';
  return knownAddress(emails, context, now) ?? seatError(emails.length, seatsLeft(context, now));
}

/** Reads the form of the dialog. A valid form gives one invitation for each address, and each other form gives one error text. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails ?? '');
  const error = firstError(emails, context, now);
  if (error !== null) return { ok: false, errors: { emails: error } };
  return { ok: true, invitations: emails.map((email) => ({ email, role: form.role ?? 'member' })) };
}
