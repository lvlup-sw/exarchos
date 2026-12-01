/** The view of the backup settings page. This module writes each control, and the view takes the state as an argument. */
import { COPY_COUNTS, DESTINATIONS, FREQUENCIES } from './choices.js';

/** The hint of a row that the organisation locks. */
const LOCK_HINT = 'Set by your organisation';

/** Returns the text with each HTML special character as an entity. */
function escapeText(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Returns one row: the label and the control inside the row element, and the lock hint for a locked row. */
function row(type, name, id, label, control, isLocked) {
  const mark = isLocked ? ' data-disabled="true"' : '';
  const hint = isLocked ? `<p class="ik-field__hint">${LOCK_HINT}</p>` : '';
  const labelHtml = `<label class="ik-field__label" for="${id}">${label}</label>`;
  return `<div class="ik-field ik-field--${type}" data-kit="${type}" data-field="${name}"${mark}>${labelHtml}${control}${hint}</div>`;
}

/** Returns one choice row. */
function choiceRow(id, name, label, options, value, isLocked) {
  const items = options.map((option) => `<option value="${option.value}"${option.value === value ? ' selected' : ''}>${option.label}</option>`);
  return row('choice', name, id, label, `<select class="ik-field__control" id="${id}" name="${name}"${isLocked ? ' disabled' : ''}>${items.join('')}</select>`, isLocked);
}

/** Returns the segmented row of the frequency. */
function frequencyRow(value, isLocked) {
  const items = FREQUENCIES.map((option) => {
    const checked = option.value === value ? ' checked' : '';
    return `<label class="ik-segment"><input type="radio" name="frequency" value="${option.value}"${checked}>${option.label}</label>`;
  });
  const state = isLocked ? ' data-disabled="true" id="backup-frequency" disabled' : ' id="backup-frequency"';
  const hint = isLocked ? `<p class="ik-field__hint">${LOCK_HINT}</p>` : '';
  const body = `<legend class="ik-field__label">Frequency</legend><div class="ik-field__control">${items.join('')}</div>${hint}`;
  return `<fieldset class="ik-field ik-field--segmented" data-kit="segmented" data-field="frequency"${state}>${body}</fieldset>`;
}

/** Returns one section of the page: its anchor, its heading and its rows. */
function section(id, heading, rows) {
  return `<section class="backup__section" id="${id}"><h2 class="backup__heading">${heading}</h2>${rows.join('')}</section>`;
}

/** Returns the HTML of the page for a state. A locked setting is disabled and shows the lock hint. */
export function renderBackupPage({ values, locked }) {
  const off = (key) => (locked.includes(key) ? ' disabled' : '');
  const encryptInput = `<input class="ik-field__control" type="checkbox" role="switch" id="backup-encrypt" name="encrypt" value="on"${values.encrypt ? ' checked' : ''}${off('encrypt')}>`;
  const timeInput = `<input class="ik-field__control" type="text" id="backup-start-time" name="startTime" value="${escapeText(values.startTime)}"${off('startTime')}>`;
  const destination = [
    choiceRow('backup-destination', 'destination', 'Back up to', DESTINATIONS, values.destination, locked.includes('destination')),
    row('switch', 'encrypt', 'backup-encrypt', 'Encrypt backups', encryptInput, locked.includes('encrypt')),
  ];
  const schedule = [
    frequencyRow(values.frequency, locked.includes('frequency')),
    row('text', 'startTime', 'backup-start-time', 'Start time', timeInput, locked.includes('startTime')),
  ];
  const retention = [choiceRow('backup-keep-copies', 'keepCopies', 'Copies to keep', COPY_COUNTS, values.keepCopies, locked.includes('keepCopies'))];
  const actions = [
    '<button class="ik-button" data-kit="button" data-kind="secondary" type="reset" name="revert">Revert</button>',
    '<button class="ik-button" data-kit="button" data-kind="primary" type="submit" name="save">Save changes</button>',
  ];
  return [
    '<form class="backup" method="post">',
    '<h1 class="backup__title">Backup settings</h1>',
    section('section-destination', 'Destination', destination),
    section('section-schedule', 'Schedule', schedule),
    section('section-retention', 'Retention', retention),
    `<div class="backup__actions">${actions.join('')}</div>`,
    '</form>',
  ].join('');
}
