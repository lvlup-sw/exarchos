/** The invitation form of one address, and the function that reads it. */
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';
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

/** Returns the seat note of the dialog. */
function seatNote(context, now) {
  const left = seatsLeft(context, now);
  const text = left === 0 ? COPY.seatsNone : `${left} of ${context.seatLimit} seats left`;
  const full = left === 0 ? ' invite-seats--full' : '';
  return `<p class="invite-seats${full}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog. It holds the address field, the role field, the seat note and the two buttons. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options, value: form.role ?? 'member' });
  const body = `${emails}${role}${seatNote(context, now)}`;
  const full = seatsLeft(context, now) === 0;
  const footer = `${button({ label: COPY.dialogCancel })}${button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: full })}`;
  return `<form id="invite-form" method="post" action="/admin/members/invite">${dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer })}</form>`;
}

/** Returns the Resend and Revoke buttons of one invitation. A button is disabled when the viewer cannot do the action. */
function rowActions(viewer, invitation) {
  const hidden = `<input type="hidden" name="id" value="${escapeHtml(invitation.id)}">`;
  const resend = button({ label: COPY.resend, type: 'submit', name: 'action', value: 'resend', disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.revoke, kind: 'danger', type: 'submit', name: 'action', value: 'revoke', disabled: !can(viewer, 'invitation.revoke', invitation) });
  return `<form class="invite-row-actions" method="post" action="/admin/members/invitations">${hidden}${resend}${revoke}</form>`;
}

/** Returns the section of the pending invitations, the oldest first. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const sorted = [...invitations].sort((left, right) => Date.parse(left.sentAt) - Date.parse(right.sentAt));
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = sorted.map((invitation) => {
    const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, rowActions(viewer, invitation)] });
  });
  const title = `<h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section class="invite-pending" id="pending-invitations">${title}<div class="invite-pending__scroll">${dataTable({ columns, rows })}</div></section>`;
}
