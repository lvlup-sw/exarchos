/** The invitation form of one address, and the function that reads it. */
import { badge, button, dialog, dataTable, selectField, tableRow, textArea } from '#ui-kit';
import { assignableRoles, can } from '#permissions';

import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { expiryLabel, isEmail, isExpired, normalizeEmail, roleLabel, seatsLeft } from './model.js';

/** Returns the role options of the form. The role `member` is the first choice when the viewer can give it. */
function roleOptions(viewer) {
  return assignableRoles(viewer)
    .map((role) => `<option value="${role}"${role === 'member' ? ' selected' : ''}>${escapeHtml(roleLabel(role))}</option>`)
    .join('');
}

/** Returns the invitation form of one address. The onboarding screen shows it. */
export function renderInviteForm({ viewer, error = '' }) {
  const message = error === '' ? '' : `<p class="invite-inline__error" role="alert">${escapeHtml(error)}</p>`;
  const email = `<label for="invite-email">${COPY.inviteEmail}</label><input id="invite-email" name="email" type="email">`;
  const role = `<label for="invite-role">${COPY.inviteRole}</label><select id="invite-role" name="role">${roleOptions(viewer)}</select>`;
  return `<form class="invite-inline" id="invite-form" method="post" action="/admin/members/invite">${email}${role}<button type="submit">${COPY.inviteSend}</button>${message}</form>`;
}

/** Reads the form of one address. A valid form gives the invitation, and each other form gives an error text. */
export function submitInvite(form, context) {
  const email = normalizeEmail(form.email ?? '');
  if (!isEmail(email)) return { ok: false, error: COPY.inviteInvalid };
  return { ok: true, invitation: { email, role: form.role ?? 'member', sentAt: context.now } };
}

/** Returns the role that the Role field selects: the chosen one, else `member`, else the first role. */
function selectedRole(roles, chosen) {
  if (roles.includes(chosen)) return chosen;
  return roles.includes('member') ? 'member' : (roles[0] ?? '');
}

/** Returns the seat note. With no free seat it has the modifier for the error colour. */
function seatNote(free, limit) {
  const full = free === 0;
  const text = full ? COPY.seatsNone : `${free} of ${limit} seats left`;
  return `<p class="invite-seats${full ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog: the address field, the Role field, the seat note and the two buttons, in one form. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options, value: selectedRole(roles, form.role) });
  const body = `${emails}${role}${seatNote(free, context.seatLimit)}`;
  const cancel = button({ label: COPY.dialogCancel, type: 'button' });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0 || roles.length === 0 });
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns one small form with one button for a row of the pending invitations. */
function rowAction(viewer, invitation, action, label, kind) {
  const hidden = `<input type="hidden" name="id" value="${escapeHtml(invitation.id)}">`;
  const control = button({ label, kind, type: 'submit', disabled: !can(viewer, `invitation.${action}`, invitation) });
  return `<form class="invite-row-action" method="post" action="/admin/members/invitations/${action}">${hidden}${control}</form>`;
}

/** Returns the invitations with the soonest expiry first. */
function byExpiry(invitations) {
  return [...invitations].sort((left, right) => Date.parse(left.sentAt) - Date.parse(right.sentAt));
}

/** Returns the section of the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const rows = byExpiry(invitations).map((invitation) => {
    const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    const actions = `${rowAction(viewer, invitation, 'resend', COPY.resend, 'secondary')} ${rowAction(viewer, invitation, 'revoke', COPY.revoke, 'danger')}`;
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions] });
  });
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const table = dataTable({ columns, rows });
  return `<section class="invite-pending" id="pending-invitations"><h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
