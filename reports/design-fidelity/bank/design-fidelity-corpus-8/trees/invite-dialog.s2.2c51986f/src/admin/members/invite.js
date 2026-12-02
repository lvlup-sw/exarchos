/** The invitation form of one address, the invitation dialog of several addresses, and the list of pending invitations. */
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

/** Returns the role that the dialog selects: the chosen role, else `member`, else the first role that the viewer can give. */
function selectedRole(roles, chosen) {
  if (roles.includes(chosen)) return chosen;
  return roles.includes('member') ? 'member' : roles[0];
}

/** Returns the seat note of the dialog. With no free seat it reads as full. */
function seatNote(left, limit) {
  const full = left === 0;
  const text = full ? COPY.seatsNone : COPY.seatsLeft(left, limit);
  return `<p class="invite-dialog__seats${full ? ' invite-dialog__seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog of several addresses. A viewer who cannot invite gets no dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  if (!can(viewer, 'member.invite') || roles.length === 0) return '';
  const left = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-dialog-role', name: 'role', label: COPY.dialogRole, options, value: selectedRole(roles, form.role) });
  const fields = `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${emails}${role}</form>`;
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'close' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: left === 0, attrs: { form: 'invite-form' } });
  return dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body: `${fields}${seatNote(left, context.seatLimit)}`, footer: `${cancel}${send}` });
}

/** Returns the expiry cell of a pending invitation. An expired invitation shows a red badge. */
function expiryCell(invitation, now) {
  return isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
}

/** Returns the Resend and Revoke buttons of a pending invitation. A button is disabled when the viewer cannot do its action. */
function actionsCell(viewer, invitation) {
  const control = (label, kind, action) =>
    button({ label, kind, type: 'button', disabled: !can(viewer, action, invitation), attrs: { 'data-action': action, 'data-invitation-id': invitation.id } });
  const resend = control(COPY.pendingResend, 'secondary', 'invitation.resend');
  const revoke = control(COPY.pendingRevoke, 'danger', 'invitation.revoke');
  return `<div class="pending-invitations__actions">${resend}${revoke}</div>`;
}

/** The columns of the table of pending invitations. */
const PENDING_COLUMNS = [
  { key: 'email', label: COPY.pendingEmail },
  { key: 'role', label: COPY.pendingRole },
  { key: 'expires', label: COPY.pendingExpires },
  { key: 'actions', label: COPY.pendingActions },
];

/** Returns the section of pending invitations in the order of the input. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const rows = invitations.map((invitation) =>
    tableRow({
      cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), actionsCell(viewer, invitation)],
      attrs: { 'data-invitation-id': invitation.id },
    }),
  );
  const heading = `<h2 class="pending-invitations__title">${escapeHtml(COPY.pendingTitle(invitations.length))}</h2>`;
  return `<section class="pending-invitations" id="pending-invitations">${heading}${dataTable({ columns: PENDING_COLUMNS, rows })}</section>`;
}
