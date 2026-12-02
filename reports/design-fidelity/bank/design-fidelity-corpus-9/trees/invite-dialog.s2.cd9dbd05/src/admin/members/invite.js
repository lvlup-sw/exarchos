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

/** Returns the seat note of the dialog. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  const text = free === 0 ? COPY.seatsNone : `${free} of ${context.seatLimit} seats left`;
  return `<p class="invite-dialog__seats" id="invite-seats" data-full="${free === 0}">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog for several addresses. A viewer who cannot invite gets no dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  if (!can(viewer, 'member.invite')) return '';
  const roles = assignableRoles(viewer);
  const role = roles.includes(form.role) ? form.role : roles.includes('member') ? 'member' : roles[0];
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const roleField = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, value: role, options: roles.map((value) => ({ value, label: roleLabel(value) })) });
  const body = `${emails}${roleField}${seatNote(context, now)}`;
  const cancel = button({ label: COPY.dialogCancel, attrs: { 'data-action': 'close-dialog' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: seatsLeft(context, now) === 0 });
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<div class="invite-dialog"><form id="invite-form" method="post" action="/admin/members/invite">${box}</form></div>`;
}

/** Returns a small form that sends one action for one invitation. */
function invitationAction(viewer, invitation, action, label, kind) {
  const url = `/admin/members/invitations/${action}`;
  const control = button({ label, kind, type: 'submit', disabled: !can(viewer, `invitation.${action}`, invitation) });
  return `<form method="post" action="${url}"><input type="hidden" name="id" value="${escapeHtml(invitation.id)}">${control}</form>`;
}

/** Returns the table of the invitations that nobody accepted. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingEmail },
    { key: 'role', label: COPY.pendingRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = invitations.map((invitation) => {
    const expiry = isExpired(invitation, now) ? badge({ label: expiryLabel(invitation, now), tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    const actions = `${invitationAction(viewer, invitation, 'resend', COPY.resend, 'secondary')}${invitationAction(viewer, invitation, 'revoke', COPY.revoke, 'danger')}`;
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, `<div class="pending-invitations__actions">${actions}</div>`], attrs: { 'data-invitation-id': invitation.id } });
  });
  const title = `<h2 class="pending-invitations__title">${COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section class="pending-invitations" id="pending-invitations">${title}${dataTable({ id: 'pending-invitations-table', columns, rows })}</section>`;
}
