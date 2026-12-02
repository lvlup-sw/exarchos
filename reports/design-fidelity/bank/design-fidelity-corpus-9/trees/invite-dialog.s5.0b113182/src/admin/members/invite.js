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

/** Returns the text of the seat note. */
function seatsText(free, limit) {
  return free === 0 ? COPY.seatsNone : `${free} of ${limit} seats left`;
}

/** Returns the role that the role field selects. The chosen role stays after a refused form. */
function chosenRole(viewer, form) {
  const roles = assignableRoles(viewer);
  if (form.role !== undefined && roles.includes(form.role)) return form.role;
  return roles.includes('member') ? 'member' : (roles[0] ?? '');
}

/** Returns the invitation dialog: the address field, the role field, the seat note and the two buttons. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', rows: 3, error: errors.emails ?? '' });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value: chosenRole(viewer, form) });
  const seats = `<p class="invite-dialog__seats" id="invite-seats"${free === 0 ? ' data-full="true"' : ''}>${escapeHtml(seatsText(free, context.seatLimit))}</p>`;
  const body = `<form class="invite-dialog__form" id="invite-form" method="post" action="/admin/members/invite">${emails}${role}${seats}</form>`;
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button', attrs: { 'data-action': 'cancel' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0, attrs: { form: 'invite-form' } });
  return `<div class="invite-dialog">${dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` })}</div>`;
}

/** Returns the expiry cell of an invitation. An expired invitation gets the red badge, and each other one gets plain text. */
function expiryCell(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.pendingExpired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the two buttons of an invitation. A button is enabled only when the viewer can do its action. */
function invitationActions(viewer, invitation) {
  const attrs = { 'data-invitation-id': invitation.id };
  const resend = button({ label: COPY.resend, kind: 'secondary', disabled: !can(viewer, 'invitation.resend', invitation), attrs: { ...attrs, 'data-action': 'resend' } });
  const revoke = button({ label: COPY.revoke, kind: 'danger', disabled: !can(viewer, 'invitation.revoke', invitation), attrs: { ...attrs, 'data-action': 'revoke' } });
  return `<div class="pending-invitations__actions">${resend}${revoke}</div>`;
}

/** Returns the list of pending invitations. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingEmail },
    { key: 'role', label: COPY.pendingRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = invitations.map((invitation) => tableRow({
    cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiryCell(invitation, now), invitationActions(viewer, invitation)],
    attrs: { 'data-invitation-id': invitation.id },
  }));
  const heading = `<h2 class="pending-invitations__title">${COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section class="pending-invitations" id="pending-invitations">${heading}${dataTable({ id: 'pending-invitations-table', columns, rows })}</section>`;
}
