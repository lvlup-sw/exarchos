/** The view of the backup settings page. The input kit builds each control, and the view takes the state as an argument. */
import { actionButton, choiceField, segmentedField, switchField, textField } from '#input-kit';

import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';
import { row } from './rows.js';

/** Returns one section of the page: its anchor, its heading and its rows. */
function section(id, heading, rows) {
  return `<section class="backup__section" id="${id}"><h2 class="backup__heading">${heading}</h2>${rows.join('')}</section>`;
}

/** Returns the HTML of the page for a state. */
export function renderBackupPage({ values, locked }) {
  const destination = [
    row(choiceField, { id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination }, locked),
    row(switchField, { id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: values.encrypt }, locked),
  ];
  const schedule = [
    row(segmentedField, { id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency }, locked),
    row(textField, { id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime }, locked),
  ];
  const retention = [row(choiceField, { id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies }, locked)];
  const revert = actionButton({ name: 'revert', label: 'Revert', type: 'reset' });
  const save = actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' });
  return [
    '<form class="backup" method="post">',
    '<h1 class="backup__title">Backup settings</h1>',
    section('section-destination', 'Destination', destination),
    section('section-schedule', 'Schedule', schedule),
    section('section-retention', 'Retention', retention),
    `<div class="backup__actions">${revert}${save}</div>`,
    '</form>',
  ].join('');
}
