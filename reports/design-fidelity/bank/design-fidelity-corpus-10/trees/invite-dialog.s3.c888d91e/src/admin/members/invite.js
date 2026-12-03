/** The invitation form of one address, the invitation dialog and the list of pending invitations. */
import { assignableRoles, can } from '#permissions';
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';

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

/** Returns the role that the dialog selects: the chosen role, else `member`, else the first role the viewer can give. */
function selectedRole(roles, chosen) {
  if (chosen !== undefined && roles.includes(chosen)) return chosen;
  return roles.includes('member') ? 'member' : (roles[0] ?? '');
}

/** Returns the seat note. With no free seat it reads "No seats left". */
function seatNote(left, limit) {
  const full = left === 0;
  const text = full ? COPY.seatsNone : COPY.seatsLeft(left, limit);
  return `<p class="invite-dialog__seats${full ? ' invite-dialog__seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog. A refused form keeps the typed text and the chosen role, and shows its one error. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  const left = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-dialog-role', name: 'role', label: COPY.dialogRole, options, value: selectedRole(roles, form.role) });
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'close' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: left === 0 || roles.length === 0, attrs: { form: 'invite-form' } });
  const body = `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${emails}${role}${seatNote(left, context.seatLimit)}</form>`;
  return `<div class="invite-dialog">${dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` })}</div>`;
}

/** The columns of the table of pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: escapeHtml(COPY.columnEmail) },
  { key: 'role', label: escapeHtml(COPY.columnRole) },
  { key: 'expires', label: escapeHtml(COPY.columnExpires) },
  { key: 'actions', label: escapeHtml(COPY.columnActions) },
];

/** Returns one button of a pending invitation. It is enabled only when the viewer can do the action. */
function invitationAction(viewer, invitation, action, label, kind) {
  const attrs = { 'data-action': action, 'data-invitation-id': invitation.id };
  return button({ label, kind, type: 'button', disabled: !can(viewer, action, invitation), attrs });
}

/** Returns one row of a pending invitation. An expired invitation shows the red badge, and each other shows plain text. */
function pendingRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: expiryLabel(invitation, now), tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const resend = invitationAction(viewer, invitation, 'invitation.resend', COPY.resend, 'secondary');
  const revoke = invitationAction(viewer, invitation, 'invitation.revoke', COPY.revoke, 'danger');
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, `<span class="invite-pending__actions">${resend}${revoke}</span>`];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** Returns the section of pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations = [], now }) {
  if (invitations.length === 0) return '';
  const heading = `<h2 class="invite-pending__title">${escapeHtml(COPY.pendingTitle(invitations.length))}</h2>`;
  const rows = invitations.map((invitation) => pendingRow(viewer, invitation, now));
  return `<section class="invite-pending" id="pending-invitations">${heading}${dataTable({ columns: PENDING_COLUMNS, rows })}</section>`;
}
