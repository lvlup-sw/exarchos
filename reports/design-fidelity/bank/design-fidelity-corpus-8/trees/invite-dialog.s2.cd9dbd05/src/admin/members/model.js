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

/** The most addresses that one form can hold. */
export const MAX_INVITES = 10;

/** The time that an invitation is valid, in milliseconds. */
const INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** The length of one day, in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** Returns the time that an invitation has left, in milliseconds. At seven days or more the time left is zero. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITE_LIFETIME_MS - Date.parse(now);
}

/** Tells if an invitation has no time left. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the addresses of a text, in lower case, with no repeat, in the order of the input. */
export function parseEmails(text) {
  const parts = String(text ?? '').split(/[\s,;]+/).map(normalizeEmail).filter((part) => part !== '');
  return [...new Set(parts)];
}

/** Returns the number of free seats. Each member and each invitation that is not expired holds one seat. */
export function seatsLeft(context, now) {
  const open = context.invitations.filter((invitation) => !isExpired(invitation, now));
  return Math.max(0, context.seatLimit - context.members.length - open.length);
}

/** Returns the text of the expiry of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.max(1, Math.floor(left / DAY_MS) - 1);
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

/** Reads the form of the dialog. An accepted form gives one invitation for each address. A refused form gives one error text. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const refuse = (text) => ({ ok: false, errors: { emails: text } });
  if (emails.length === 0) return refuse('Enter at least one email address.');
  const bad = emails.find((email) => !isEmail(email));
  if (bad !== undefined) return refuse(`${bad} is not a valid email address.`);
  if (emails.length > MAX_INVITES) return refuse(`You can invite ${MAX_INVITES} people at a time.`);
  const known = knownError(emails, context, now);
  if (known !== '') return refuse(known);
  const free = seatsLeft(context, now);
  if (emails.length > free) return refuse(seatsError(free));
  return { ok: true, invitations: emails.map((email) => ({ email, role: form.role ?? 'member' })) };
}
