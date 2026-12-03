/** The view of the backup settings page. */
import { actionButton, choiceField, segmentedField, switchField, textField } from '#input-kit';

import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** The hint below the control of a locked setting. */
const LOCKED_HINT = 'Set by your organisation';

/** Returns the HTML of the page for a state. A state holds the settings as `values` and the locked keys as `locked`. */
export function renderBackupPage(state) {
  const { values, locked } = state;
  const lock = (key) => {
    const disabled = locked.includes(key);
    return { disabled, hint: disabled ? LOCKED_HINT : '' };
  };
  return [
    '<form class="backup" method="post">',
    '<h1 class="backup__title">Backup settings</h1>',
    '<section class="backup__section" id="section-destination">',
    '<h2 class="backup__heading">Destination</h2>',
    choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination, ...lock('destination') }),
    switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: values.encrypt === true, ...lock('encrypt') }),
    '</section>',
    '<section class="backup__section" id="section-schedule">',
    '<h2 class="backup__heading">Schedule</h2>',
    segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency, ...lock('frequency') }),
    textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime, ...lock('startTime') }),
    '</section>',
    '<section class="backup__section" id="section-retention">',
    '<h2 class="backup__heading">Retention</h2>',
    choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies, ...lock('keepCopies') }),
    '</section>',
    '<div class="backup__actions">',
    actionButton({ name: 'revert', label: 'Revert', kind: 'secondary', type: 'reset' }),
    actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' }),
    '</div>',
    '</form>',
  ].join('\n');
}
