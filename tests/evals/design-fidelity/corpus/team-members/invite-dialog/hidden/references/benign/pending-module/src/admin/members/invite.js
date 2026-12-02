/** The invitation dialog, the invitation form of one address and the function that reads that form. The pending invitations are in `pending.js`. */
import { assignableRoles } from '#permissions';
import { button, dialog, selectField, textArea } from '#ui-kit';

import { escapeHtml } from '../../shared/html.js';

import { COPY } from './copy.js';
import { isEmail, normalizeEmail, roleLabel, seatsLeft } from './model.js';

export { renderPendingInvitations } from './pending.js';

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

/** Returns the seat note of the dialog. A team with no free seat gets the full mark. */
function seatNote(left, limit) {
  const text = left === 0 ? COPY.noSeats : `${left} of ${limit} ${COPY.seatsLeft}`;
  return `<p class="invite__seats" id="invite-seats"${left === 0 ? ' data-full="true"' : ''}>${escapeHtml(text)}</p>`;
}

/** Returns the two fields of the dialog with what the person typed. */
function dialogFields(viewer, form, errors) {
  const emails = textArea({ id: 'invite-emails', name: 'emails', label: COPY.dialogEmails, value: form.emails ?? '', error: errors.emails ?? '', attrs: { form: 'invite-form' } });
  const options = assignableRoles(viewer).map((role) => ({ value: role, label: roleLabel(role) }));
  return `${emails}${selectField({ id: 'invite-dialog-role', name: 'role', label: COPY.inviteRole, value: form.role ?? 'member', options, attrs: { form: 'invite-form' } })}`;
}

/** Returns the HTML of the invitation dialog. A state with no form and no errors is the empty dialog. */
export function renderInviteDialog({ viewer, context, now, form = {}, errors = {} }) {
  const left = seatsLeft(context, now);
  const body = `<form id="invite-form" method="post" action="/admin/members/invite"></form><div class="invite__form">${dialogFields(viewer, form, errors)}${seatNote(left, context.seatLimit)}</div>`;
  const cancel = button({ label: COPY.cancel, name: 'intent', value: 'cancel', attrs: { form: 'invite-form' } });
  const send = button({ label: COPY.dialogSend, kind: 'primary', type: 'submit', name: 'intent', value: 'send', disabled: left === 0, attrs: { form: 'invite-form' } });
  return dialog({ id: 'invite-dialog', title: COPY.dialogTitle, body, footer: `${cancel}${send}` });
}
