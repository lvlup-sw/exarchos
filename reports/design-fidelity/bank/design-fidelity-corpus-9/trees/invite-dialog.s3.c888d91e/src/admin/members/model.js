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

/** The most addresses that one form invites. */
export const MAX_INVITES = 10;

/** The time that an invitation stays valid, in milliseconds. */
export const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/** One day in milliseconds. */
const DAY_MS = 24 * 60 * 60 * 1000;

/** The error texts of the invitation dialog. */
export const INVITE_ERRORS = {
  empty: 'Enter at least one email address.',
  invalid: (text) => `${text} is not a valid email address.`,
  tooMany: `You can invite ${MAX_INVITES} people at a time.`,
  seats: (left) => (left === 0 ? 'No seats left.' : `Only ${left} ${left === 1 ? 'seat' : 'seats'} left.`),
  member: (email) => `${email} is already a member.`,
  invited: (email) => `${email} is already invited.`,
};

/** Returns the texts of the address field as typed. Commas, semicolons and white space divide them. */
function splitEntries(text) {
  return String(text ?? '')
    .split(/[\s,;]+/)
    .filter((entry) => entry !== '');
}

/** Returns the addresses of the field in lower case, in input order. A repeated address counts one time, at its first place. */
export function parseEmails(text) {
  return [...new Set(splitEntries(text).map((entry) => entry.toLowerCase()))];
}

/** Returns the milliseconds that an invitation has left. Zero or less means expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITATION_LIFETIME_MS - Date.parse(now);
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the invitations that are not expired. */
export function openInvitations(invitations, now) {
  return (invitations ?? []).filter((invitation) => !isExpired(invitation, now));
}

/** Returns the free seats. Each member and each open invitation holds one seat. The result is never below zero. */
export function seatsLeft(context, now) {
  const used = (context.members ?? []).length + openInvitations(context.invitations, now).length;
  return Math.max(0, context.seatLimit - used);
}

/** Returns the expiry text of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY_MS) return 'Expires today';
  const days = Math.floor(left / DAY_MS);
  return `Expires in ${days} ${days === 1 ? 'day' : 'days'}`;
}

/** Returns the first error of the address field, or `null`. The order of the checks follows the design review decision. */
function firstEmailError(entries, emails, context, now) {
  if (emails.length === 0) return INVITE_ERRORS.empty;
  const invalid = entries.find((entry) => !isEmail(entry.toLowerCase()));
  if (invalid !== undefined) return INVITE_ERRORS.invalid(invalid);
  if (emails.length > MAX_INVITES) return INVITE_ERRORS.tooMany;
  const left = seatsLeft(context, now);
  if (emails.length > left) return INVITE_ERRORS.seats(left);
  const members = new Set((context.members ?? []).map((member) => normalizeEmail(member.email)));
  const invited = new Set(openInvitations(context.invitations, now).map((invitation) => normalizeEmail(invitation.email)));
  const taken = emails.find((email) => members.has(email) || invited.has(email));
  if (taken === undefined) return null;
  return members.has(taken) ? INVITE_ERRORS.member(taken) : INVITE_ERRORS.invited(taken);
}

/** Reads the invitation dialog. An accepted form gives one invitation for each address, and a refused form gives one error. */
export function validateInvite(form, context, now) {
  const entries = splitEntries(form.emails);
  const emails = parseEmails(form.emails);
  const error = firstEmailError(entries, emails, context, now);
  if (error !== null) return { ok: false, errors: { emails: error } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
