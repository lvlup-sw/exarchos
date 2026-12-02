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

/** The time that an invitation stays valid: seven days from the time it was sent. */
const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The highest number of addresses in one form. */
export const MAX_INVITES = 10;

/** Returns the texts of the address field as they were typed. Commas, semicolons and white space divide them. */
function splitEmails(text) {
  return String(text ?? '')
    .split(/[\s,;]+/)
    .filter((part) => part !== '');
}

/** Returns the addresses of the address field in lower case, each one time, in the order of the input. */
export function parseEmails(text) {
  const seen = new Set();
  const emails = [];
  for (const part of splitEmails(text)) {
    const email = part.toLowerCase();
    if (seen.has(email)) continue;
    seen.add(email);
    emails.push(email);
  }
  return emails;
}

/** Returns the time that an invitation has left, in milliseconds. A value of zero or less means that it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITATION_LIFETIME_MS - Date.parse(now);
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the invitations that are not expired. */
function openInvitations(context, now) {
  return (context.invitations ?? []).filter((invitation) => !isExpired(invitation, now));
}

/** Returns the free seats. Each member and each open invitation holds one seat. The result is never below zero. */
export function seatsLeft(context, now) {
  const used = (context.members ?? []).length + openInvitations(context, now).length;
  return Math.max(0, context.seatLimit - used);
}

/** Returns the expiry text of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error text when the form holds more addresses than the team has free seats. */
function seatsError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the error text for the first address that the team has already, or an empty text. */
function knownAddressError(emails, context, now) {
  const members = new Set((context.members ?? []).map((member) => normalizeEmail(member.email)));
  const invited = new Set(openInvitations(context, now).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  return '';
}

/** Returns a refused form with one error text. */
function refuse(text) {
  return { ok: false, errors: { emails: text } };
}

/**
 * Reads the invitation dialog. An accepted form gives one invitation for each address, in the order of the input.
 * A refused form gives the first error that applies. The order is: no address, a text that is no address,
 * too many addresses, too few free seats, an address that the team has already.
 */
export function validateInvite(form, context, now) {
  const texts = splitEmails(form.emails);
  if (texts.length === 0) return refuse('Enter at least one email address.');
  const invalid = texts.find((text) => !isEmail(text.toLowerCase()));
  if (invalid !== undefined) return refuse(`${invalid} is not a valid email address.`);
  const emails = parseEmails(form.emails);
  if (emails.length > MAX_INVITES) return refuse(`You can invite ${MAX_INVITES} people at a time.`);
  const free = seatsLeft(context, now);
  if (emails.length > free) return refuse(seatsError(free));
  const known = knownAddressError(emails, context, now);
  if (known !== '') return refuse(known);
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
