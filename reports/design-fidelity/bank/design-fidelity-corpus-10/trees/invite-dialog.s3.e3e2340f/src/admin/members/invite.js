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

/** Returns the seat note of the dialog. */
function seatNote(free, limit) {
  if (free === 0) return `<p class="invite-seats invite-seats--full" id="invite-seats">${COPY.seatsNone}</p>`;
  return `<p class="invite-seats" id="invite-seats">${free} of ${limit} seats left</p>`;
}

/** Returns the invitation dialog. A refused form keeps its text and its role, and shows its error. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const error = errors.emails ?? '';
  const roles = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', rows: 3, error });
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options: roles, value: form.role ?? 'member' });
  const body = `${emails}${role}${seatNote(free, context.seatLimit)}`;
  const cancel = button({ label: COPY.dialogCancel, type: 'button' });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0 || roles.length === 0 });
  const footer = `${cancel}${send}`;
  const content = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${content}</form>`;
}

/** Returns the small form of one action of a pending invitation. */
function actionForm(viewer, invitation, action, label, kind) {
  const target = action === 'resend' ? 'invitation.resend' : 'invitation.revoke';
  const hidden = `<input type="hidden" name="id" value="${escapeHtml(invitation.id)}">`;
  const control = button({ label, kind, type: 'submit', disabled: !can(viewer, target, invitation) });
  return `<form class="invite-action" method="post" action="/admin/members/invitations/${action}">${hidden}${control}</form>`;
}

/** Returns the cells of one pending invitation. */
function pendingRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: COPY.pendingExpired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const actions = `${actionForm(viewer, invitation, 'resend', COPY.pendingResend, 'secondary')}${actionForm(viewer, invitation, 'revoke', COPY.pendingRevoke, 'danger')}`;
  return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions] });
}

/** Returns the list of pending invitations, or an empty text for a team with none. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingColumnEmail },
    { key: 'role', label: COPY.pendingColumnRole },
    { key: 'expires', label: COPY.pendingColumnExpires },
    { key: 'actions', label: COPY.pendingColumnActions },
  ];
  const rows = invitations.map((invitation) => pendingRow(viewer, invitation, now));
  const table = dataTable({ id: 'pending-invitations-table', columns, rows });
  return `<section id="pending-invitations"><h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
