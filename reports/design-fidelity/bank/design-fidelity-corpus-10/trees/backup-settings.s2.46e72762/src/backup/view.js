/** The view of the backup settings page. It builds each control with the input kit. */
import { actionButton, choiceField, escapeHtml, segmentedField, switchField, textField } from '#input-kit';

import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** The hint of a locked row. */
const LOCKED_HINT = 'Set by your organisation';

/** Returns one section with its heading and rows. */
function section(id, heading, rows) {
  return `<section class="backup__section" id="${id}"><h2 class="backup__heading">${escapeHtml(heading)}</h2>${rows.join('')}</section>`;
}

/** Returns the HTML of the page for a state. A state holds the settings as `values` and the locked keys as `locked`. */
export function renderBackupPage(state) {
  const { values, locked } = state;
  const lock = (key) => {
    const isLocked = locked.includes(key);
    return { disabled: isLocked, hint: isLocked ? LOCKED_HINT : '' };
  };
  const destination = section('section-destination', 'Destination', [
    choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination, ...lock('destination') }),
    switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: values.encrypt, ...lock('encrypt') }),
  ]);
  const schedule = section('section-schedule', 'Schedule', [
    segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency, ...lock('frequency') }),
    textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime, ...lock('startTime') }),
  ]);
  const retention = section('section-retention', 'Retention', [
    choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies, ...lock('keepCopies') }),
  ]);
  const actions = `<div class="backup__actions">${actionButton({ name: 'revert', label: 'Revert', kind: 'secondary', type: 'reset' })}${actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' })}</div>`;
  return `<form class="backup" method="post"><h1 class="backup__title">Backup settings</h1>${destination}${schedule}${retention}${actions}</form>`;
}
