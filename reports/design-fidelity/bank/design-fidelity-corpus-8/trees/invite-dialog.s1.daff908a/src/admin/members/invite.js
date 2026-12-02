/** The invitation form of one address, the invitation dialog of several addresses, and the list of pending invitations. */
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

/** Returns the role that the dialog selects. The chosen role stays after a refused form. Else `member` is the first choice when the viewer can give it. */
function selectedRole(roles, form) {
  if (form.role !== undefined && roles.includes(form.role)) return form.role;
  if (roles.includes('member')) return 'member';
  return roles[0] ?? '';
}

/** Returns the seat note of the dialog. */
function seatNote(free, limit) {
  const full = free === 0;
  const text = full ? COPY.seatsNone : `${free} of ${limit} seats left`;
  return `<p class="invite-seats${full ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog. It takes several addresses and one role, and it shows the free seats. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', rows: 3, error: errors.emails ?? '' });
  const role = selectField({
    id: 'invite-dialog-role',
    name: 'role',
    label: COPY.dialogRole,
    options: roles.map((value) => ({ value, label: roleLabel(value) })),
    value: selectedRole(roles, form),
  });
  const footer = `${button({ label: COPY.dialogCancel, kind: 'secondary', type: 'button' })}${button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0 })}`;
  const body = `${emails}${role}${seatNote(free, context.seatLimit)}`;
  const content = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${content}</form>`;
}

/** Returns the actions of one pending invitation. Each button is enabled only when the viewer can do its action. */
function invitationActions(viewer, invitation) {
  const resend = button({ label: COPY.pendingResend, kind: 'secondary', name: 'resend', value: invitation.id, disabled: !can(viewer, 'invitation.resend', invitation) });
  const revoke = button({ label: COPY.pendingRevoke, kind: 'danger', name: 'revoke', value: invitation.id, disabled: !can(viewer, 'invitation.revoke', invitation) });
  return `<span class="pending-invitations__actions">${resend}${revoke}</span>`;
}

/** Returns the expiry of one invitation. An expired invitation shows a red badge, and each other invitation shows plain text. */
function invitationExpiry(invitation, now) {
  if (isExpired(invitation, now)) return badge({ label: COPY.pendingExpired, tone: 'danger' });
  return escapeHtml(expiryLabel(invitation, now));
}

/** Returns the list of the invitations that nobody accepted yet. A team with no invitation gets an empty text. */
export function renderPendingInvitations({ viewer, invitations = [], now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: escapeHtml(COPY.pendingEmail) },
    { key: 'role', label: escapeHtml(COPY.pendingRole) },
    { key: 'expires', label: escapeHtml(COPY.pendingExpires) },
    { key: 'actions', label: escapeHtml(COPY.pendingActions) },
  ];
  const rows = invitations.map((invitation) =>
    tableRow({
      cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), invitationExpiry(invitation, now), invitationActions(viewer, invitation)],
      attrs: { 'data-invitation': invitation.id },
    }),
  );
  const heading = `<h2 class="pending-invitations__title">${escapeHtml(`${COPY.pendingTitle} (${invitations.length})`)}</h2>`;
  return `<section class="pending-invitations" id="pending-invitations">${heading}${dataTable({ columns, rows })}</section>`;
}
