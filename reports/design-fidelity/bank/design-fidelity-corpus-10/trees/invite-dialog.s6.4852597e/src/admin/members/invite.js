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

/** Returns the role of the dialog: the chosen role when the viewer can give it, else member, else the first role. */
function chosenRole(roles, role) {
  if (roles.includes(role)) return role;
  return roles.includes('member') ? 'member' : roles[0];
}

/** Returns the seat note of the dialog. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  const full = free === 0;
  const text = full ? 'No seats left' : `${free} of ${context.seatLimit} seats left`;
  return `<p class="invite-seats${full ? ' invite-seats--full' : ''}" id="invite-seats">${escapeHtml(text)}</p>`;
}

/** Returns the invitation dialog. A viewer who cannot invite gets no dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  if (roles.length === 0) return '';
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: 'Email addresses', value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({
    id: 'invite-role',
    name: 'role',
    label: 'Role',
    options: roles.map((value) => ({ value, label: roleLabel(value) })),
    value: chosenRole(roles, form.role),
  });
  const body = `${emails}${role}${seatNote(context, now)}`;
  const footer = `${button({ label: 'Cancel', attrs: { 'data-action': 'close-invite' } })}${button({ label: 'Send invitations', kind: 'primary', type: 'submit', disabled: seatsLeft(context, now) === 0 })}`;
  const dlg = dialog({ id: 'invite-dialog', title: 'Invite members', body, footer });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${dlg}</form>`;
}

/** Returns the form of one action on one invitation. */
function invitationAction(viewer, invitation, action, label, kind) {
  const path = action === 'invitation.resend' ? 'resend' : 'revoke';
  const control = button({ label, kind, type: 'submit', disabled: !can(viewer, action, invitation) });
  return `<form class="invite-action" method="post" action="/admin/members/invitations/${path}"><input type="hidden" name="id" value="${escapeHtml(invitation.id)}">${control}</form>`;
}

/** Returns the section of the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [{ key: 'email', label: 'Email' }, { key: 'role', label: 'Role' }, { key: 'expires', label: 'Expires' }, { key: 'actions', label: 'Actions' }];
  const rows = invitations.map((invitation) => {
    const expires = isExpired(invitation, now) ? badge({ label: 'Expired', tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    const actions = `${invitationAction(viewer, invitation, 'invitation.resend', 'Resend', 'secondary')}${invitationAction(viewer, invitation, 'invitation.revoke', 'Revoke', 'danger')}`;
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expires, actions] });
  });
  const heading = `<h2 class="invite-pending__title">Pending invitations (${invitations.length})</h2>`;
  return `<section class="invite-pending" id="pending-invitations">${heading}${dataTable({ columns, rows })}</section>`;
}
