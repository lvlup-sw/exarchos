/** The invitation form of one address, the invitation dialog and the pending invitations. */
import { badge, button, dataTable, dialog, selectField, tableRow, textArea } from '#ui-kit';
import { assignableRoles, can } from '#permissions';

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
  const free = seatsLeft(context, now);
  const text = free === 0 ? INVITE_COPY.noSeats : `${free} of ${context.seatLimit} seats left`;
  return `<p class="invite-seats${free === 0 ? ' invite-seats--full' : ''}" id="invite-seats">${text}</p>`;
}

/** Returns the invitation dialog: the addresses, the role, the seat note and the two buttons. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const free = seatsLeft(context, now);
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: INVITE_COPY.emails, value: form.emails ?? '', error: errors.emails ?? '' });
  const role = selectField({ id: 'invite-role', name: 'role', label: INVITE_COPY.role, options, value: form.role ?? 'member' });
  const body = `${emails}${role}${seatNote(context, now)}`;
  const footer = `${button({ label: INVITE_COPY.cancel })}${button({ label: INVITE_COPY.send, kind: 'primary', type: 'submit', disabled: free === 0 })}`;
  const dlg = dialog({ id: 'invite-dialog', title: INVITE_COPY.title, body, footer });
  return `<form class="invite-dialog" id="invite-form" method="post" action="/admin/members/invite">${dlg}</form>`;
}

/** Returns the form of one action on one invitation. The button is enabled only when the viewer can do the action. */
function actionForm(viewer, invitation, verb, label, kind) {
  const action = `invitation.${verb}`;
  const url = `/admin/members/invitations/${encodeURIComponent(invitation.id)}/${verb}`;
  const hidden = `<input type="hidden" name="invitation" value="${escapeHtml(invitation.id)}">`;
  const submit = button({ label, kind, type: 'submit', disabled: !can(viewer, action, invitation) });
  return `<form class="invite-action" method="post" action="${url}">${hidden}${submit}</form>`;
}

/** Returns one row of the pending invitations. */
function pendingRow(viewer, invitation, now) {
  const expiry = isExpired(invitation, now) ? badge({ label: INVITE_COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
  const actions = `${actionForm(viewer, invitation, 'resend', INVITE_COPY.resend, 'secondary')}${actionForm(viewer, invitation, 'revoke', INVITE_COPY.revoke, 'danger')}`;
  const cells = [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expiry, actions];
  return tableRow({ cells, attrs: { 'data-invitation-id': invitation.id } });
}

/** Returns the section of the pending invitations. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: INVITE_COPY.columnExpires },
    { key: 'actions', label: INVITE_COPY.columnActions },
  ];
  const table = dataTable({ id: 'pending-invitations-table', columns, rows: invitations.map((invitation) => pendingRow(viewer, invitation, now)) });
  return `<section class="invite-pending" id="pending-invitations"><h2 class="invite-pending__title">${INVITE_COPY.pending} (${invitations.length})</h2>${table}</section>`;
}
