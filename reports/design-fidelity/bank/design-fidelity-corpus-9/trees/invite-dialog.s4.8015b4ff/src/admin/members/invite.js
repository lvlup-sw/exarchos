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

/** Returns the role that the form selects. A missing or unavailable role gives Member, or the first role that the viewer can give. */
function chosenRole(roles, wanted) {
  if (roles.includes(wanted)) return wanted;
  return roles.includes('member') ? 'member' : roles[0];
}

/** Returns the seat note of the dialog. */
function seatNote(free, limit) {
  const full = free === 0;
  const text = full ? COPY.noSeats : `${free} of ${limit} seats left`;
  return `<p class="invite-seats${full ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog for several addresses. A viewer who cannot invite gets no dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  if (!can(viewer, 'member.invite')) return '';
  const roles = assignableRoles(viewer);
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({
    id: 'invite-role',
    name: 'role',
    label: COPY.inviteRole,
    options: roles.map((value) => ({ value, label: roleLabel(value) })),
    value: chosenRole(roles, form.role),
  });
  const body = `<div class="invite-dialog">${emails}${role}${seatNote(free, context.seatLimit)}</div>`;
  const cancel = button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button' });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0 });
  const footer = `<div class="invite-foot">${cancel}${send}</div>`;
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns one small form with one button that posts the invitation id. */
function invitationAction(invitation, action, label, kind, viewer) {
  const allowed = can(viewer, `invitation.${action}`, invitation);
  const control = button({ label, kind, type: 'submit', name: 'id', value: invitation.id, disabled: !allowed });
  return `<form class="invite-action" method="post" action="/admin/members/invitations/${action}">${control}</form>`;
}

/** Returns the expiry cell of an invitation. An expired invitation shows a badge. */
function expiryCell(invitation, now) {
  return isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
}

/** Returns the list of pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const rows = invitations.map((invitation) => tableRow({
    cells: [
      escapeHtml(invitation.email),
      escapeHtml(roleLabel(invitation.role)),
      expiryCell(invitation, now),
      `${invitationAction(invitation, 'resend', COPY.resend, 'secondary', viewer)}${invitationAction(invitation, 'revoke', COPY.revoke, 'danger', viewer)}`,
    ],
    attrs: { 'data-invitation': invitation.id },
  }));
  const table = dataTable({ id: 'pending-invitations-table', columns, rows });
  return `<section class="invite-pending" id="pending-invitations"><h2 class="invite-pending__title">${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
