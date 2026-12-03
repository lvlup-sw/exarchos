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

/** Returns the role that the form selects. A role that the viewer cannot give falls back to `member`, or to the first role. */
function selectedRole(roles, role) {
  if (roles.includes(role)) return role;
  return roles.includes('member') ? 'member' : (roles[0] ?? '');
}

/** Returns the seat note of the dialog. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  const text = free === 0 ? COPY.seatsNone : `${free} of ${context.seatLimit} seats left`;
  const full = free === 0 ? ' invite-dialog__seats--full' : '';
  return `<p class="invite-dialog__seats${full}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the dialog of the invitation of several addresses. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  const error = errors.emails ?? '';
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error });
  const role = selectField({
    id: 'invite-role',
    name: 'role',
    label: COPY.inviteRole,
    options: roles.map((value) => ({ value, label: roleLabel(value) })),
    value: selectedRole(roles, form.role),
  });
  const blocked = roles.length === 0 || seatsLeft(context, now) === 0;
  const footer = `${button({ label: COPY.dialogCancel })}${button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: blocked })}`;
  const body = `${emails}${role}${seatNote(context, now)}`;
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns one row of the pending invitations. */
function pendingRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const act = (action, label, kind) => button({
    label,
    kind,
    name: 'action',
    value: action,
    disabled: !can(viewer, `invitation.${action}`, invitation),
    attrs: { 'data-invitation-id': invitation.id },
  });
  const actions = `${act('resend', COPY.resend, 'secondary')} ${act('revoke', COPY.revoke, 'danger')}`;
  return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions] });
}

/** Returns the section of the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingEmail },
    { key: 'role', label: COPY.inviteRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = invitations.map((invitation) => pendingRow(viewer, invitation, now));
  const heading = `<h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>`;
  return `<section class="invite-pending" id="pending-invitations">${heading}${dataTable({ columns, rows })}</section>`;
}
