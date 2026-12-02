/** The view of the backup settings page. It builds each control with the input kit and gets its state as an argument. */
import { actionButton, choiceField, segmentedField, switchField, textField } from '#input-kit';

import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** The hint of a row that the organisation locks. */
const LOCKED_HINT = 'Set by your organisation';

/** Returns one section: the heading and then the rows. */
function section(id, heading, rows) {
  const lines = [`<h2 class="backup__heading">${heading}</h2>`, ...rows];
  return `  <section class="backup__section" id="${id}">\n${lines.map((line) => `    ${line}`).join('\n')}\n  </section>`;
}

/** Returns the HTML of the page for a state. A state holds the settings as `values` and the locked keys as `locked`. */
export function renderBackupPage(state) {
  const { values, locked } = state;
  const lock = (name) => (locked.includes(name) ? { disabled: true, hint: LOCKED_HINT } : { disabled: false, hint: '' });
  const destination = [
    choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination, ...lock('destination') }),
    switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: values.encrypt === true, ...lock('encrypt') }),
  ];
  const schedule = [
    segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency, ...lock('frequency') }),
    textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime ?? '', ...lock('startTime') }),
  ];
  const retention = [
    choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies, ...lock('keepCopies') }),
  ];
  const buttons = [
    actionButton({ name: 'revert', label: 'Revert', kind: 'secondary', type: 'reset' }),
    actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' }),
  ];
  return [
    '<form class="backup" method="post">',
    '  <h1 class="backup__title">Backup settings</h1>',
    section('section-destination', 'Destination', destination),
    section('section-schedule', 'Schedule', schedule),
    section('section-retention', 'Retention', retention),
    '  <div class="backup__actions">',
    ...buttons.map((button) => `    ${button}`),
    '  </div>',
    '</form>',
  ].join('\n');
}
