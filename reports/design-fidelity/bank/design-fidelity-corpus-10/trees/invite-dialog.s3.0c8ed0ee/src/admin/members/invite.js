/** The invitation form of one address, and the function that reads it. */
import { assignableRoles, can } from '#permissions';
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { COPY, INVITE_COPY } from './copy.js';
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
  const text = left === 0 ? INVITE_COPY.noSeats : `${left} of ${context.seatLimit} seats left`;
  const full = left === 0 ? ' invite-seats--full' : '';
  return `<p class="invite-seats${full}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog. A viewer who cannot invite sees it with Send invitations disabled. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: INVITE_COPY.emailsLabel, value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({ id: 'invite-role', name: 'role', label: INVITE_COPY.roleLabel, options: roles, value: form.role ?? 'member' });
  const body = `<div class="invite-fields">${emails}${role}${seatNote(context, now)}</div>`;
  const canSend = can(viewer, 'member.invite') && seatsLeft(context, now) > 0;
  const cancel = button({ label: INVITE_COPY.cancel, attrs: { 'data-action': 'cancel-invite' } });
  const send = button({ label: INVITE_COPY.sendMany, kind: 'primary', type: 'submit', disabled: !canSend });
  const box = dialog({ id: 'invite-dialog', title: INVITE_COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the buttons of one pending invitation. A button is disabled when the viewer cannot do the action. */
function invitationActions(viewer, invitation) {
  const resend = button({ label: INVITE_COPY.resend, disabled: !can(viewer, 'invitation.resend', invitation), attrs: { 'data-action': 'resend-invitation', 'data-invitation-id': invitation.id } });
  const revoke = button({ label: INVITE_COPY.revoke, kind: 'danger', disabled: !can(viewer, 'invitation.revoke', invitation), attrs: { 'data-action': 'revoke-invitation', 'data-invitation-id': invitation.id } });
  return `${resend}${revoke}`;
}

/** Returns the section of the pending invitations, or an empty text for a team with no invitation. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const rows = invitations.map((invitation) => {
    const expires = isExpired(invitation, now) ? badge({ label: INVITE_COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expires, invitationActions(viewer, invitation)] });
  });
  const columns = [
    { key: 'email', label: INVITE_COPY.columnEmail },
    { key: 'role', label: INVITE_COPY.columnRole },
    { key: 'expires', label: INVITE_COPY.columnExpires },
    { key: 'actions', label: INVITE_COPY.columnActions },
  ];
  const table = dataTable({ columns, rows });
  return `<section id="pending-invitations"><h2>${escapeHtml(INVITE_COPY.pendingTitle)} (${invitations.length})</h2>${table}</section>`;
}
