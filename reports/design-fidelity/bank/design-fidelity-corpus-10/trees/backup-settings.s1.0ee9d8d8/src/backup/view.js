/** The view of the backup settings page. It builds each control with the input kit. */
import { actionButton, choiceField, segmentedField, switchField, textField } from '#input-kit';

import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** The hint of a locked row. */
const LOCKED_HINT = 'Set by your organisation';

/** Returns the HTML of the page for a state. A state holds the settings as `values` and the locked keys as `locked`. */
export function renderBackupPage(state) {
  const { values, locked } = state;
  const lockOf = (key) => (locked.includes(key) ? { disabled: true, hint: LOCKED_HINT } : { disabled: false, hint: '' });
  const destination = choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination, ...lockOf('destination') });
  const encrypt = switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: values.encrypt === true, ...lockOf('encrypt') });
  const frequency = segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency, ...lockOf('frequency') });
  const startTime = textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime, ...lockOf('startTime') });
  const keepCopies = choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies, ...lockOf('keepCopies') });
  const revert = actionButton({ name: 'revert', label: 'Revert', kind: 'secondary', type: 'reset' });
  const save = actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' });
  return [
    '<form class="backup" method="post">',
    '<h1 class="backup__title">Backup settings</h1>',
    `<section class="backup__section" id="section-destination"><h2 class="backup__heading">Destination</h2>${destination}${encrypt}</section>`,
    `<section class="backup__section" id="section-schedule"><h2 class="backup__heading">Schedule</h2>${frequency}${startTime}</section>`,
    `<section class="backup__section" id="section-retention"><h2 class="backup__heading">Retention</h2>${keepCopies}</section>`,
    `<div class="backup__actions">${revert}${save}</div>`,
    '</form>',
  ].join('');
}
