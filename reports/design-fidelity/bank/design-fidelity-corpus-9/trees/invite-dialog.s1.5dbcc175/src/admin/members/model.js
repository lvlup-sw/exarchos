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

/** The number of addresses that one form invites at most. */
export const MAX_INVITES = 10;

/** The time that an invitation stays valid, in milliseconds. */
const INVITE_VALID_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day, in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns the time in milliseconds that an invitation has left. Zero or less means that it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITE_VALID_MS - Date.parse(now);
}

/** Tells if an invitation is expired. At exactly seven days after it was sent, it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the addresses of a text. Commas, semicolons and white space divide them. Each address is in lower case and occurs one time. */
export function parseEmails(text) {
  const seen = new Set();
  for (const part of String(text ?? '').split(/[\s,;]+/)) {
    const email = normalizeEmail(part);
    if (email !== '') seen.add(email);
  }
  return [...seen];
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. The number is never below zero. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now)).length;
  return Math.max(0, context.seatLimit - context.members.length - open);
}

/** Returns the expiry text of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error text for too few free seats. */
function seatsError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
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

/** Reads the form of the invitation dialog. It gives the invitations, or the first error that applies. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails ?? '');
  const refuse = (text) => ({ ok: false, errors: { emails: text } });
  if (emails.length === 0) return refuse('Enter at least one email address.');
  const invalid = emails.find((email) => !isEmail(email));
  if (invalid !== undefined) return refuse(`${invalid} is not a valid email address.`);
  if (emails.length > MAX_INVITES) return refuse(`You can invite ${MAX_INVITES} people at a time.`);
  const free = seatsLeft(context, now);
  if (emails.length > free) return refuse(seatsError(free));
  const known = knownError(emails, context, now);
  if (known !== '') return refuse(known);
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
