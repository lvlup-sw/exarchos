/** The view of the backup settings page. The input kit builds each control, and the view takes the state as an argument. */
import * as kit from '#input-kit';

import * as choices from './choices.js';

/** Returns the options of a locked row, and no option for an open row. */
function lockOf(locked, key) {
  return locked.includes(key) ? { disabled: true, hint: 'Set by your organisation' } : {};
}

/** Returns the HTML of the page for a state. */
export function renderBackupPage({ values, locked }) {
  return `<form class="backup" method="post">
  <h1 class="backup__title">Backup settings</h1>
  <section class="backup__section" id="section-destination">
    <h2 class="backup__heading">Destination</h2>
    ${kit.choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: choices.DESTINATIONS, value: values.destination, ...lockOf(locked, 'destination') })}
    ${kit.switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: values.encrypt, ...lockOf(locked, 'encrypt') })}
  </section>
  <section class="backup__section" id="section-schedule">
    <h2 class="backup__heading">Schedule</h2>
    ${kit.segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: choices.FREQUENCIES, value: values.frequency, ...lockOf(locked, 'frequency') })}
    ${kit.textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime, ...lockOf(locked, 'startTime') })}
  </section>
  <section class="backup__section" id="section-retention">
    <h2 class="backup__heading">Retention</h2>
    ${kit.choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: choices.COPY_COUNTS, value: values.keepCopies, ...lockOf(locked, 'keepCopies') })}
  </section>
  <div class="backup__actions">
    ${kit.actionButton({ name: 'revert', label: 'Revert', type: 'reset' })}
    ${kit.actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' })}
  </div>
</form>`;
}
