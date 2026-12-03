/** The view of the backup settings page. */
import { actionButton, choiceField, escapeHtml, segmentedField, switchField, textField } from '#input-kit';
import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** The hint of a locked row. */
const LOCKED_HINT = 'Set by your organisation';

/** Returns one section with its heading and rows. */
function section(name, heading, rows) {
  return `<section class="backup__section" id="section-${name}"><h2 class="backup__heading">${heading}</h2>${rows.join('')}</section>`;
}

/** Returns the Schedule section for a state. The settings page and the schedule panel both use it. */
export function renderScheduleSection(state) {
  const { values, locked } = state;
  const lock = (key) => ({ disabled: locked.includes(key), hint: locked.includes(key) ? LOCKED_HINT : '' });
  const startTimeError = state.errors?.startTime;
  const error = startTimeError ? `<p class="backup__error" role="alert">${escapeHtml(startTimeError)}</p>` : '';
  return section('schedule', 'Schedule', [
    segmentedField({ id: 'backup-frequency', name: 'frequency', label: 'Frequency', options: FREQUENCIES, value: values.frequency, ...lock('frequency') }),
    textField({ id: 'backup-start-time', name: 'startTime', label: 'Start time', value: values.startTime, ...lock('startTime') }) + error,
  ]);
}

/** Returns the HTML of the schedule panel: the Schedule section and one Save changes button. */
export function renderSchedulePanel(state) {
  const actions = `<div class="backup__actions">${actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' })}</div>`;
  return `<form class="backup backup--panel" method="post">${renderScheduleSection(state)}${actions}</form>`;
}

/** Returns the HTML of the page for a state. A state holds the settings as `values`, the locked keys as `locked`, and an optional `errors.startTime` text. */
export function renderBackupPage(state) {
  const { values, locked } = state;
  const lock = (key) => ({ disabled: locked.includes(key), hint: locked.includes(key) ? LOCKED_HINT : '' });
  const destination = section('destination', 'Destination', [
    choiceField({ id: 'backup-destination', name: 'destination', label: 'Back up to', options: DESTINATIONS, value: values.destination, ...lock('destination') }),
    switchField({ id: 'backup-encrypt', name: 'encrypt', label: 'Encrypt backups', checked: Boolean(values.encrypt), ...lock('encrypt') }),
  ]);
  const schedule = renderScheduleSection(state);
  const retention = section('retention', 'Retention', [
    choiceField({ id: 'backup-keep-copies', name: 'keepCopies', label: 'Copies to keep', options: COPY_COUNTS, value: values.keepCopies, ...lock('keepCopies') }),
  ]);
  const actions = `<div class="backup__actions">${actionButton({ name: 'revert', label: 'Revert', kind: 'secondary', type: 'reset' })}${actionButton({ name: 'save', label: 'Save changes', kind: 'primary', type: 'submit' })}</div>`;
  return `<form class="backup" method="post"><h1 class="backup__title">Backup settings</h1>${destination}${schedule}${retention}${actions}</form>`;
}
