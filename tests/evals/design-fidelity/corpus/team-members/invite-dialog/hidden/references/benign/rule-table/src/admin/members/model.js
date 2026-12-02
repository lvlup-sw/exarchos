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

/** The most addresses that one invitation form takes. */
const MOST_ADDRESSES = 10;

/** The milliseconds of one day, and the days that an invitation stays valid. */
const ONE_DAY = 24 * 60 * 60 * 1000;
const VALID_DAYS = 7;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. Each one is in lower case and occurs one time. */
export function parseEmails(text) {
  const parts = String(text).toLowerCase().match(/[^\s,;]+/g) ?? [];
  return parts.filter((part, index) => parts.indexOf(part) === index);
}

/** Returns the time at which an invitation is expired, in milliseconds. */
function endOf(invitation) {
  return new Date(invitation.sentAt).getTime() + VALID_DAYS * ONE_DAY;
}

/** Returns the invitations that are not expired at the given time. */
function openInvitations(context, now) {
  const time = new Date(now).getTime();
  return context.invitations.filter((invitation) => endOf(invitation) > time);
}

/** Tells if an invitation is expired at the given time. */
export function isExpired(invitation, now) {
  return endOf(invitation) <= new Date(now).getTime();
}

/** Returns the text of the expiry of an invitation: `Expired`, `Expires today` or the whole days that it has left. */
export function expiryLabel(invitation, now) {
  if (isExpired(invitation, now)) return 'Expired';
  const days = Math.trunc((endOf(invitation) - new Date(now).getTime()) / ONE_DAY);
  if (days === 0) return 'Expires today';
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the seats that are free. Each member and each invitation that is not expired holds one seat. */
export function seatsLeft(context, now) {
  const free = context.seatLimit - context.members.length - openInvitations(context, now).length;
  return free > 0 ? free : 0;
}

/** Returns the text for a list that the free seats do not hold. */
function seatText(seats) {
  if (seats < 1) return 'No seats left.';
  return seats > 1 ? `Only ${seats} seats left.` : 'Only 1 seat left.';
}

/** The rules of the form, in the order of their errors. Each one returns an error text, or undefined for a form that keeps the rule. */
const RULES = [
  ({ emails }) => (emails.length < 1 ? 'Enter at least one email address.' : undefined),
  ({ emails }) => emails.filter((email) => !isEmail(email)).map((email) => `${email} is not a valid email address.`)[0],
  ({ emails }) => (emails.length > MOST_ADDRESSES ? 'You can invite 10 people at a time.' : undefined),
  ({ emails, members, invited }) => emails.flatMap((email) => (members.includes(email) ? [`${email} is already a member.`] : invited.includes(email) ? [`${email} is already invited.`] : []))[0],
  ({ emails, seats }) => (emails.length > seats ? seatText(seats) : undefined),
];

/** Reads the form of the dialog. A valid form gives one invitation for each address, and each other form gives one error text. */
export function validateInvite(form, context, now) {
  const facts = {
    emails: parseEmails(form.emails ?? ''),
    members: context.members.map((member) => member.email.toLowerCase()),
    invited: openInvitations(context, now).map((invitation) => invitation.email.toLowerCase()),
    seats: seatsLeft(context, now),
  };
  for (const rule of RULES) {
    const error = rule(facts);
    if (error !== undefined) return { ok: false, errors: { emails: error } };
  }
  return { ok: true, invitations: facts.emails.map((email) => ({ email, role: form.role ?? 'member' })) };
}
