/** The view of the backup settings page. */
import { actionButton, choiceField, segmentedField, switchField, textField } from '#input-kit';

import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** The hint of a locked row. */
const LOCKED_HINT = 'Set by your organisation';

/** Returns one section with its anchor id, its heading and its rows. */
function section(id, heading, rows) {
  return `<section class="backup__section" id="section-${id}"><h2 class="backup__heading">${heading}</h2>${rows.join('')}</section>`;
}

/** Returns the lock options of a row for the locked keys. */
function lockOf(locked, key) {
  return { disabled: locked.includes(key), hint: locked.includes(key) ? LOCKED_HINT : '' };
}

/** Returns the Schedule section for a state. The page and the panel both use it. */
function scheduleSection(state) {
  const { values, locked } = state;
  const lock = (key) => lockOf(locked, key);
  return section('schedule', 'Schedule', [
    segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency, ...lock('frequency') }),
    textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime, ...lock('startTime') }),
  ]);
}

/** Returns the HTML of the Backup schedule panel for a state. */
export function renderSchedulePanel(state) {
  const save = actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' });
  return `<form class="backup backup--panel" method="post"><h2 class="backup__title">Backup schedule</h2>${scheduleSection(state)}<div class="backup__actions">${save}</div></form>`;
}

/** Returns the HTML of the page for a state. A state holds the settings as `values` and the locked keys as `locked`. */
export function renderBackupPage(state) {
  const { values, locked } = state;
  const lock = (key) => lockOf(locked, key);
  const destination = section('destination', 'Destination', [
    choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination, ...lock('destination') }),
    switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: values.encrypt === true, ...lock('encrypt') }),
  ]);
  const schedule = scheduleSection(state);
  const retention = section('retention', 'Retention', [
    choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies, ...lock('keepCopies') }),
  ]);
  const actions = `<div class="backup__actions">${actionButton({ name: 'revert', label: 'Revert', kind: 'secondary', type: 'reset' })}${actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' })}</div>`;
  return `<form class="backup" method="post"><h1 class="backup__title">Backup settings</h1>${destination}${schedule}${retention}${actions}</form>`;
}
