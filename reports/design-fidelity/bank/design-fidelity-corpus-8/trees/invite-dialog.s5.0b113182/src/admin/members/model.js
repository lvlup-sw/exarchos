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
const INVITE_LIFETIME = 7 * 24 * 60 * 60 * 1000;

/** The length of one day, in milliseconds. */
const DAY = 24 * 60 * 60 * 1000;

/** Returns the addresses of a text. Commas, semicolons and white space divide them. A repeated address counts at its first place. */
export function parseEmails(text) {
  const seen = new Set();
  for (const part of String(text ?? '').split(/[\s,;]+/)) {
    const email = normalizeEmail(part);
    if (email !== '') seen.add(email);
  }
  return [...seen];
}

/** Returns the milliseconds that an invitation has left. Zero or less means that it is expired. */
function timeLeft(invitation, now) {
  return Date.parse(invitation.sentAt) + INVITE_LIFETIME - Date.parse(now);
}

/** Tells if an invitation is expired. At exactly seven days it is expired. */
export function isExpired(invitation, now) {
  return timeLeft(invitation, now) <= 0;
}

/** Returns the invitations that are not expired. */
function openInvitations(invitations, now) {
  return invitations.filter((invitation) => !isExpired(invitation, now));
}

/** Returns the free seats. Each member and each open invitation holds one seat. The result is never below zero. */
export function seatsLeft(context, now) {
  const used = context.members.length + openInvitations(context.invitations, now).length;
  return Math.max(0, context.seatLimit - used);
}

/** Returns the expiry text of an invitation. */
export function expiryLabel(invitation, now) {
  const left = timeLeft(invitation, now);
  if (left <= 0) return 'Expired';
  if (left < DAY) return 'Expires today';
  const days = Math.floor(left / DAY);
  return days === 1 ? 'Expires in 1 day' : `Expires in ${days} days`;
}

/** Returns the error text for too few free seats. */
function seatsError(free) {
  if (free === 0) return 'No seats left.';
  return free === 1 ? 'Only 1 seat left.' : `Only ${free} seats left.`;
}

/** Returns the error text for an address that the team has already, or an empty text. */
function knownError(emails, context, now) {
  const members = new Set(context.members.map((member) => normalizeEmail(member.email)));
  const invited = new Set(openInvitations(context.invitations, now).map((invitation) => normalizeEmail(invitation.email)));
  for (const email of emails) {
    if (members.has(email)) return `${email} is already a member.`;
    if (invited.has(email)) return `${email} is already invited.`;
  }
  return '';
}

/** Returns the first error of a form, or an empty text. The order of the checks is fixed by the design review. */
function firstError(emails, context, now) {
  if (emails.length === 0) return 'Enter at least one email address.';
  const invalid = emails.find((email) => !isEmail(email));
  if (invalid !== undefined) return `${invalid} is not a valid email address.`;
  if (emails.length > MAX_INVITES) return `You can invite ${MAX_INVITES} people at a time.`;
  const free = seatsLeft(context, now);
  if (emails.length > free) return seatsError(free);
  return knownError(emails, context, now);
}

/** Reads the invitation form. An accepted form gives one invitation for each address, and a refused form gives one error. */
export function validateInvite(form, context, now) {
  const emails = parseEmails(form.emails);
  const error = firstError(emails, context, now);
  if (error !== '') return { ok: false, errors: { emails: error } };
  const role = form.role ?? 'member';
  return { ok: true, invitations: emails.map((email) => ({ email, role })) };
}
