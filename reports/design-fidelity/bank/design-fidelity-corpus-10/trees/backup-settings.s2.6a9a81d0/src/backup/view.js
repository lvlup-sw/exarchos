/** The view of the backup settings page. It builds each control with the input kit and the choices of the settings. */
import { actionButton, choiceField, segmentedField, switchField, textField } from '#input-kit';
import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** The hint that a locked row shows below its control. */
const LOCKED_HINT = 'Set by your organisation';

/** Returns the HTML of the page for a state. A state holds the settings as `values` and the locked keys as `locked`. */
export function renderBackupPage(state) {
  const { values, locked } = state;
  const isLocked = (key) => locked.includes(key);
  const hintFor = (key) => (isLocked(key) ? LOCKED_HINT : '');

  return `<form class="backup" method="post">
  <h1 class="backup__title">Backup settings</h1>
  <section class="backup__section" id="section-destination">
    <h2 class="backup__heading">Destination</h2>
    ${choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination, disabled: isLocked('destination'), hint: hintFor('destination') })}
    ${switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: Boolean(values.encrypt), disabled: isLocked('encrypt'), hint: hintFor('encrypt') })}
  </section>
  <section class="backup__section" id="section-schedule">
    <h2 class="backup__heading">Schedule</h2>
    ${segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency, disabled: isLocked('frequency'), hint: hintFor('frequency') })}
    ${textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime, disabled: isLocked('startTime'), hint: hintFor('startTime') })}
  </section>
  <section class="backup__section" id="section-retention">
    <h2 class="backup__heading">Retention</h2>
    ${choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies, disabled: isLocked('keepCopies'), hint: hintFor('keepCopies') })}
  </section>
  <div class="backup__actions">
    ${actionButton({ name: 'revert', label: 'Revert', kind: 'secondary', type: 'reset' })}
    ${actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' })}
  </div>
</form>`;
}
