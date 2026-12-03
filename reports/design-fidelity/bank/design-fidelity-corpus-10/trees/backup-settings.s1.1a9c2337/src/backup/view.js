/** The view of the backup settings page. The app shell loads tokens.css and view.css. */
import { actionButton, choiceField, segmentedField, switchField, textField } from '#input-kit';
import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

const HINT = 'Set by your organisation';

/** Returns the HTML of one section with its heading and rows. */
function section(id, heading, rows) {
  return `<section class="backup__section" id="section-${id}"><h2 class="backup__heading">${heading}</h2>${rows.join('')}</section>`;
}

/** Returns the HTML of the page for a state. A state holds the settings as `values` and the locked keys as `locked`. */
export function renderBackupPage(state) {
  const { values, locked } = state;
  const row = (key) => {
    const isLocked = locked.includes(key);
    return { disabled: isLocked, hint: isLocked ? HINT : '' };
  };
  const destination = choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination, ...row('destination') });
  const encrypt = switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: Boolean(values.encrypt), ...row('encrypt') });
  const frequency = segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency, ...row('frequency') });
  const startTime = textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime, ...row('startTime') });
  const keepCopies = choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies, ...row('keepCopies') });
  const actions = [
    actionButton({ name: 'revert', label: 'Revert', kind: 'secondary', type: 'reset' }),
    actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' }),
  ].join('');
  return [
    '<form class="backup" method="post">',
    '<h1 class="backup__title">Backup settings</h1>',
    section('destination', 'Destination', [destination, encrypt]),
    section('schedule', 'Schedule', [frequency, startTime]),
    section('retention', 'Retention', [keepCopies]),
    `<div class="backup__actions">${actions}</div>`,
    '</form>',
  ].join('');
}
