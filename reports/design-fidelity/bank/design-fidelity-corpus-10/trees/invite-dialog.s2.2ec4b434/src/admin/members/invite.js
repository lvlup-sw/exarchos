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

/** Returns the role field value: the posted role when the viewer can give it, else member, else the first role. */
function chosenRole(viewer, posted) {
  const roles = assignableRoles(viewer);
  if (roles.includes(posted)) return posted;
  return roles.includes('member') ? 'member' : (roles[0] ?? '');
}

/** Returns the seat note. */
function seatNote(free, limit) {
  const text = free <= 0 ? COPY.seatsNone : `${free} of ${limit} seats left`;
  const full = free <= 0 ? ' invite-seats--full' : '';
  return `<p class="invite-seats${full}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog of several addresses. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const free = seatsLeft(context, now);
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.inviteEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options, value: chosenRole(viewer, form.role) });
  const body = `${emails}${role}${seatNote(free, context.seatLimit)}`;
  const cancel = button({ label: COPY.inviteCancel });
  const send = button({ label: COPY.inviteSendMany, kind: 'primary', type: 'submit', disabled: free <= 0 });
  const box = dialog({ id: 'invite-dialog', title: COPY.inviteDialogTitle, body, footer: `${cancel}${send}` });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the Resend or Revoke button of an invitation in its own form. A refused action gives a disabled button. */
function actionForm(viewer, invitation, action, label, kind) {
  const allowed = can(viewer, `invitation.${action}`, invitation);
  const control = button({ label, kind, type: 'submit', name: 'invitation', value: invitation.id, disabled: !allowed });
  return `<form class="invite-action" method="post" action="/admin/members/invitations/${action}">${control}</form>`;
}

/** Returns the pending invitations section, or an empty text when there is no invitation. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: escapeHtml(COPY.columnEmail) },
    { key: 'role', label: escapeHtml(COPY.columnRole) },
    { key: 'expires', label: escapeHtml(COPY.pendingExpires) },
    { key: 'actions', label: escapeHtml(COPY.pendingActions) },
  ];
  const rows = invitations.map((invitation) => {
    const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    const actions = `${actionForm(viewer, invitation, 'resend', COPY.resend, 'secondary')}${actionForm(viewer, invitation, 'revoke', COPY.revoke, 'danger')}`;
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions], attrs: { 'data-invitation-id': invitation.id } });
  });
  const table = dataTable({ id: 'pending-table', columns, rows });
  return `<section id="pending-invitations"><h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
