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

/** The number of days that an invitation is valid from the time it was sent. */
export const INVITATION_DAYS = 7;

/** The largest number of addresses of one invitation form. */
export const MAX_INVITES = 10;

/** The length of one day in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns the time left of an invitation in milliseconds. A value of zero or less tells that it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITATION_DAYS * DAY_MS - Date.parse(now);
}

/** Tells if an invitation is expired at the given time. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns each text of the address field once, in the order of the input. Each item holds the typed text and its lower case address. */
function readTexts(text) {
  const seen = new Set();
  const items = [];
  for (const typed of String(text ?? '').split(/[\s,;]+/)) {
    if (typed === '') continue;
    const email = typed.toLowerCase();
    if (seen.has(email)) continue;
    seen.add(email);
    items.push({ typed, email });
  }
  return items;
}

/** Returns the addresses of the address field in lower case. An address that occurs more than one time counts one time, at its first place. */
export function parseEmails(text) {
  return readTexts(text).map((item) => item.email);
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. The number is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/**
 * Returns the expiry text of an invitation. A whole number of days left shows that number.
 * With a part of a day more, the text shows one day less than the whole days, and at least one day.
 * Thus 3 days left reads "Expires in 3 days", and 3 days and 10 hours left reads "Expires in 2 days".
 */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return COPY.expired;
  if (left < DAY_MS) return COPY.expiresToday;
  const whole = Math.floor(left / DAY_MS);
  const days = left % DAY_MS === 0 ? whole : Math.max(1, whole - 1);
  return COPY.expiresInDays(days);
}

/** Returns the error of an address that the team has already, or an empty text. A member comes before an invitation that is not expired. */
function knownError(item, context, now) {
  if (context.members.some((member) => normalizeEmail(member.email) === item.email)) return COPY.errorMember(item.typed);
  const invited = context.invitations.some((invitation) => normalizeEmail(invitation.email) === item.email && !isExpired(invitation, now));
  return invited ? COPY.errorInvited(item.typed) : '';
}

/** Reads the invitation form of several addresses. The first rule that the form breaks gives the one error. */
export function validateInvite(form, context, now) {
  const items = readTexts(form.emails);
  const refuse = (text) => ({ ok: false, errors: { emails: text } });
  if (items.length === 0) return refuse(COPY.errorNoAddress);
  const invalid = items.find((item) => !isEmail(item.email));
  if (invalid !== undefined) return refuse(COPY.errorInvalid(invalid.typed));
  if (items.length > MAX_INVITES) return refuse(COPY.errorTooMany(MAX_INVITES));
  for (const item of items) {
    const error = knownError(item, context, now);
    if (error !== '') return refuse(error);
  }
  const left = seatsLeft(context, now);
  if (items.length > left) return refuse(COPY.errorSeats(left));
  const role = form.role ?? 'member';
  return { ok: true, invitations: items.map((item) => ({ email: item.email, role })) };
}
