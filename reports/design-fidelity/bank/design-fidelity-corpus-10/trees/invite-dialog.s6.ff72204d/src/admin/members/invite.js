/** The invitation form of one address, the invitation dialog and the pending invitations. */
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

/** Returns the role that the form selects. It is the chosen role, else `member`, else the first role that the viewer can give. */
function selectedRole(roles, chosen) {
  if (roles.includes(chosen)) return chosen;
  return roles.includes('member') ? 'member' : (roles[0] ?? '');
}

/** Returns the seat note of the dialog. */
function seatNote(free, limit) {
  if (free === 0) return `<p class="invite-seats" data-full="true" id="invite-seats">${COPY.noSeats}</p>`;
  return `<p class="invite-seats" id="invite-seats">${free} of ${limit} seats left</p>`;
}

/** Returns the invitation dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const roles = assignableRoles(viewer);
  const free = seatsLeft(context, now);
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '' });
  const options = roles.map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.inviteRole, options, value: selectedRole(roles, form.role) });
  const cancel = button({ label: COPY.dialogCancel });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: free === 0 || roles.length === 0 });
  const body = `${emails}${role}${seatNote(free, context.seatLimit)}`;
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns one small form with one button for an action on an invitation. The button is disabled when the viewer cannot do the action. */
function invitationAction(viewer, invitation, action, label, kind) {
  const path = action === 'invitation.resend' ? 'resend' : 'revoke';
  const control = button({ label, kind, type: 'submit', name: 'invitation', value: invitation.id, disabled: !can(viewer, action, invitation) });
  return `<form method="post" action="/admin/members/invitations/${path}">${control}</form>`;
}

/** Returns the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.pendingEmail },
    { key: 'role', label: COPY.pendingRole },
    { key: 'expires', label: COPY.pendingExpires },
    { key: 'actions', label: COPY.pendingActions },
  ];
  const rows = invitations.map((invitation) => {
    const expires = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    const actions = `${invitationAction(viewer, invitation, 'invitation.resend', COPY.resend, 'secondary')}${invitationAction(viewer, invitation, 'invitation.revoke', COPY.revoke, 'danger')}`;
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expires, actions] });
  });
  const table = dataTable({ columns, rows });
  return `<section id="pending-invitations"><h2>${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
