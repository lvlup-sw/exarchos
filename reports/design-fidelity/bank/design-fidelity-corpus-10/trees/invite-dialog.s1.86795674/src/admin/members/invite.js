/** The invitation form of one address, the invitation dialog, the pending invitations, and the function that reads the form of one address. */
import { assignableRoles, can } from '#permissions';
import { badge, button, dialog, dataTable, selectField, tableRow, textArea } from '#ui-kit';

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
  const full = free === 0;
  const text = full ? COPY.seatsNone : `${free} of ${limit} seats left`;
  return `<p class="invite-seats${full ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog. A viewer who cannot invite gets no dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  if (roles.length === 0) return '';
  const error = errors.emails ?? '';
  const chosen = form.role ?? 'member';
  const emails = textArea({
    id: 'invite-dialog-emails',
    name: 'emails',
    label: COPY.dialogEmails,
    value: form.emails ?? '',
    error,
    attrs: { autofocus: error === '' ? false : true },
  });
  const role = selectField({
    id: 'invite-dialog-role',
    name: 'role',
    label: COPY.inviteRole,
    options: roles.map((value) => ({ value, label: roleLabel(value) })),
    value: chosen,
  });
  const free = seatsLeft(context, now);
  const footer = button({ label: COPY.dialogCancel }) + button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0 });
  const body = emails + role + seatNote(free, context.seatLimit);
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer });
  return `<form class="invite-form" id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns one button of a pending invitation in its own form. */
function rowAction(viewer, invitation, action, label, kind) {
  const allowed = can(viewer, `invitation.${action}`, invitation);
  const control = button({ label, kind, type: 'submit', name: 'invitation', value: invitation.id, disabled: !allowed });
  return `<form class="invite-action" method="post" action="/admin/members/invite/${action}">${control}</form>`;
}

/** Returns one row of the pending invitations. */
function pendingRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const actions = rowAction(viewer, invitation, 'resend', COPY.resend, 'secondary') + rowAction(viewer, invitation, 'revoke', COPY.revoke, 'danger');
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, `<div class="invite-actions">${actions}</div>`];
  return tableRow({ cells });
}

/** Returns the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const table = dataTable({ id: 'pending-invitations-table', columns, rows: invitations.map((invitation) => pendingRow(viewer, invitation, now)) });
  return `<section class="invite-pending" id="pending-invitations"><h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
