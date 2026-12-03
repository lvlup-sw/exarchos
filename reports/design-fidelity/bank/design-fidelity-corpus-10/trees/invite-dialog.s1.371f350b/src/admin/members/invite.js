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

/** Returns the role that the Role field selects: the chosen role when the viewer can give it, else `member`, else the first role. */
function selectedRole(roles, chosen) {
  if (roles.includes(chosen)) return chosen;
  return roles.includes('member') ? 'member' : roles[0];
}

/** Returns the seat note of the dialog. With no free seat it reads "No seats left" in the error colour. */
function seatNote(left, limit) {
  if (left === 0) return `<p class="invite-dialog__seats invite-dialog__seats--full" id="invite-seats">${escapeHtml(COPY.seatsNone)}</p>`;
  return `<p class="invite-dialog__seats" id="invite-seats">${escapeHtml(COPY.seatsLeft(left, limit))}</p>`;
}

/** Returns the invitation dialog of several addresses. A viewer who cannot invite gets an empty text. A refused form keeps the typed text and the chosen role. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  if (!can(viewer, 'member.invite')) return '';
  const roles = assignableRoles(viewer);
  const left = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', rows: 3, error: errors.emails ?? '' });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value: selectedRole(roles, form.role) });
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'cancel' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: left === 0 });
  const body = `${emails}${role}${seatNote(left, context.seatLimit)}`;
  const content = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${content}</form>`;
}

/** Returns one action button of a pending invitation. It is enabled only when the viewer can do the action on the invitation. */
function invitationButton(viewer, invitation, action, label, name, kind) {
  const attrs = { 'data-action': action, 'data-invitation-id': invitation.id, 'aria-label': name };
  return button({ label, kind, type: 'button', disabled: !can(viewer, action, invitation), attrs });
}

/** Returns the row of one pending invitation. An expired invitation shows the red badge, and each other one shows its expiry as plain text. */
function invitationRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const resend = invitationButton(viewer, invitation, 'invitation.resend', COPY.pendingResend, COPY.pendingResendName(invitation.email), 'secondary');
  const revoke = invitationButton(viewer, invitation, 'invitation.revoke', COPY.pendingRevoke, COPY.pendingRevokeName(invitation.email), 'danger');
  const actions = `<div class="pending-invitations__actions">${resend}${revoke}</div>`;
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** Returns the section of the pending invitations in the order of the data. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations = [], now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingEmail },
    { key: 'role', label: COPY.pendingRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = invitations.map((invitation) => invitationRow(viewer, invitation, now));
  const heading = `<h2 class="pending-invitations__title" id="pending-invitations-title">${escapeHtml(COPY.pendingTitle(invitations.length))}</h2>`;
  const table = dataTable({ id: 'pending-invitations-table', columns, rows });
  return `<section class="pending-invitations" id="pending-invitations" aria-labelledby="pending-invitations-title">${heading}${table}</section>`;
}
