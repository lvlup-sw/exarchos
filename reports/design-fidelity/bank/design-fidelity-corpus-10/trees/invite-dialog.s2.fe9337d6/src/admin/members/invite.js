/** The invitation form of one address, and the function that reads it. */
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

/** Returns the invitation dialog: the address field, the role field, the seat note and the two buttons. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const left = seatsLeft(context, now);
  const error = errors.emails ?? '';
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const roles = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options, value: form.role ?? 'member' });
  const text = left === 0 ? 'No seats left' : `${left} of ${context.seatLimit} seats left`;
  const note = `<p class="invite-dialog__seats${left === 0 ? ' invite-dialog__seats--full' : ''}" id="invite-seats">${text}</p>`;
  const footer = button({ label: COPY.dialogCancel }) + button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: left === 0 });
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body: emails + roles + note, footer });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the section of the pending invitations, or nothing when there is none. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const rows = invitations.map((invitation) => {
    const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    const resend = button({ label: COPY.resend, name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
    const revoke = button({ label: COPY.revoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, `${resend} ${revoke}`] });
  });
  const table = dataTable({ id: 'pending-table', columns, rows });
  return `<section id="pending-invitations"><h2>${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
