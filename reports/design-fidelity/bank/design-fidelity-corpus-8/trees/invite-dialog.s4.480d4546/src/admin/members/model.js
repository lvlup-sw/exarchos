/** The rules of the members screen as plain functions. This module returns data and no markup. */
import { ROLES } from '#permissions';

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

/** The time that an invitation is valid, in milliseconds. At exactly seven days the invitation is expired. */
export const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The highest number of addresses of one form. */
export const MAX_INVITES = 10;

/** The role of an invitation when the form gives no role. */
export const DEFAULT_ROLE = 'member';

/** The error texts of the invitation dialog. */
export const INVITE_ERRORS = {
  empty: () => 'Enter at least one email address.',
  invalid: (text) => `${text} is not a valid email address.`,
  tooMany: () => `You can invite ${MAX_INVITES} people at a time.`,
  member: (email) => `${email} is already a member.`,
  invited: (email) => `${email} is already invited.`,
  seats: (left) => (left === 0 ? 'No seats left.' : `Only ${left} ${left === 1 ? 'seat' : 'seats'} left.`),
  role: () => 'Choose a role from the list.',
};

/** Returns the addresses of the address field. Commas, semicolons and white space divide them. Each address is in lower case, and a repeated address stays only at its first place. */
export function parseEmails(text) {
  const seen = new Set();
  for (const part of String(text ?? '').split(/[\s,;]+/)) {
    const email = part.toLowerCase();
    if (email !== '') seen.add(email);
  }
  return [...seen];
}

/** Returns the time in milliseconds from now to the end of the invitation. A negative value or zero means expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITATION_LIFETIME_MS - Date.parse(now);
}

/** Tells if an invitation is expired at the given time. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. The number is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/**
 * Returns the expiry text of an invitation. A time of exactly N days reads N days.
 * When a part of a day remains, the number is one less than the whole days, as the operator answered.
 * For example, 3 days and 18 hours reads "Expires in 2 days". The number is never below 1.
 */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const whole = Math.floor(left / DAY_MS);
  const days = left % DAY_MS === 0 ? whole : Math.max(1, whole - 1);
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Returns the error of the first address that a member or an open invitation has already, or an empty text. Case is ignored. */
function knownAddressError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(context.invitations.filter((invitation) => !isExpired(invitation, now)).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return INVITE_ERRORS.member(email);
    if (invited.has(email)) return INVITE_ERRORS.invited(email);
  }
  return '';
}

/** Reads the form of the invitation dialog. The rules apply in a fixed order, and a refused form gives only the error of the first rule that it breaks. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  if (emails.length === 0) return { ok: false, errors: { emails: INVITE_ERRORS.empty() } };
  const invalid = emails.find((email) => !isEmail(email));
  if (invalid !== undefined) return { ok: false, errors: { emails: INVITE_ERRORS.invalid(invalid) } };
  if (emails.length > MAX_INVITES) return { ok: false, errors: { emails: INVITE_ERRORS.tooMany() } };
  const known = knownAddressError(emails, context, now);
  if (known !== '') return { ok: false, errors: { emails: known } };
  const left = seatsLeft(context, now);
  if (emails.length > left) return { ok: false, errors: { emails: INVITE_ERRORS.seats(left) } };
  const role = form.role === undefined || form.role === '' ? DEFAULT_ROLE : form.role;
  if (!ROLES.includes(role)) return { ok: false, errors: { role: INVITE_ERRORS.role() } };
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
