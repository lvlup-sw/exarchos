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

/** Returns the role that the Role field selects. It is the chosen role when the viewer may give it. */
function selectedRole(viewer, form) {
  const roles = assignableRoles(viewer);
  if (roles.includes(form?.role)) return form.role;
  return roles.includes('member') ? 'member' : (roles[0] ?? '');
}

/** Returns the seat note of the dialog. */
function seatNote(context, now) {
  const free = seatsLeft(context, now);
  if (free <= 0) return `<p class="invite-seats invite-seats--full" id="invite-seats">${COPY.noSeats}</p>`;
  return `<p class="invite-seats" id="invite-seats">${free} of ${context.seatLimit} seats left</p>`;
}

/** Returns the invitation dialog. The form wraps the dialog of the kit. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form?.emails ?? '', error: errors?.emails ?? '' });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  const role = selectField({ id: 'invite-role', name: 'role', label: COPY.dialogRole, options, value: selectedRole(viewer, form) });
  const full = seatsLeft(context, now) <= 0;
  const footer = `${button({ label: COPY.dialogCancel })}${button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', disabled: full })}`;
  const box = dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body: `${emails}${role}${seatNote(context, now)}`, footer });
  return `<form id="invite-form" method="post" action="/admin/members/invite">${box}</form>`;
}

/** Returns the buttons of one pending invitation. A button is disabled when the viewer cannot do its action. */
function invitationActions(viewer, invitation) {
  const base = `/admin/members/invitations/${encodeURIComponent(invitation.id)}`;
  const resend = button({ label: COPY.resend, type: 'submit', disabled: !can(viewer, 'invitation.resend', invitation), attrs: { formaction: `${base}/resend` } });
  const revoke = button({ label: COPY.revoke, kind: 'danger', type: 'submit', disabled: !can(viewer, 'invitation.revoke', invitation), attrs: { formaction: `${base}/revoke` } });
  return `<form class="invite-actions" method="post" action="${escapeHtml(base)}/resend">${resend}${revoke}</form>`;
}

/** Returns the list of pending invitations, oldest first. A team with no invitation gets no section. */
export function renderPendingInvitations({ viewer, invitations, now }) {
  if (invitations.length === 0) return '';
  const sorted = [...invitations].sort((left, right) => Date.parse(left.sentAt) - Date.parse(right.sentAt));
  const rows = sorted.map((invitation) => {
    const expires = isExpired(invitation, now) ? badge({ label: COPY.expired, tone: 'danger' }) : escapeHtml(expiryLabel(invitation, now));
    return tableRow({ cells: [escapeHtml(invitation.email), escapeHtml(roleLabel(invitation.role)), expires, invitationActions(viewer, invitation)] });
  });
  const columns = [
    { key: 'email', label: COPY.columnEmail },
    { key: 'role', label: COPY.columnRole },
    { key: 'expires', label: COPY.columnExpires },
    { key: 'actions', label: COPY.columnActions },
  ];
  const table = dataTable({ columns, rows });
  return `<section id="pending-invitations"><h2>${COPY.pendingTitle} (${invitations.length})</h2>${table}</section>`;
}
