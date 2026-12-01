/** The sync preferences page. It has the markup of the input kit, and the preferences client holds the stored values. */
import { actionButton, choiceField, switchField, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseForm } from './model.js';
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** The kit functions of the page, for a caller that needs them. */
export const kit = { actionButton, choiceField, switchField, textField };

/** Returns the text with each HTML special character as an entity. */
function escapeText(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Returns one row: the label and the control, inside the row element. */
function row(type, name, id, label, control, disabled) {
  const mark = disabled ? ' data-disabled="true"' : '';
  const labelHtml = `<label class="ik-field__label" for="${id}">${label}</label>`;
  return `<div class="ik-field ik-field--${type}" data-kit="${type}" data-field="${name}"${mark}>${labelHtml}${control}</div>`;
}

/** Returns one switch row. */
function switchRow(id, name, label, checked, disabled = false) {
  const state = `${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}`;
  return row('switch', name, id, label, `<input class="ik-field__control" type="checkbox" role="switch" id="${id}" name="${name}" value="on"${state}>`, disabled);
}

/** Returns one choice row. */
function choiceRow(id, name, label, options, value, disabled = false) {
  const items = options.map((option) => `<option value="${option.value}"${option.value === value ? ' selected' : ''}>${option.label}</option>`);
  return row('choice', name, id, label, `<select class="ik-field__control" id="${id}" name="${name}"${disabled ? ' disabled' : ''}>${items.join('')}</select>`, disabled);
}

/** Returns one section of the page: its anchor, its heading and its rows. */
function section(id, heading, rows) {
  return `<section class="prefs__section" id="${id}"><h2 class="prefs__heading">${heading}</h2>${rows.join('')}</section>`;
}

/** Returns the HTML of the page for the given preferences. With sync off, the two rows that depend on sync are disabled. */
export function renderPreferencesPage(prefs) {
  const paused = !prefs.syncEnabled;
  const sync = [
    switchRow('pref-sync-enabled', 'syncEnabled', 'Sync this device', prefs.syncEnabled),
    choiceRow('pref-interval', 'interval', 'Sync every', SYNC_INTERVALS, prefs.interval, paused),
    switchRow('pref-wifi-only', 'wifiOnly', 'Wi-Fi only', prefs.wifiOnly, paused),
  ];
  const conflicts = [choiceRow('pref-conflict-policy', 'conflictPolicy', 'When two edits conflict', CONFLICT_POLICIES, prefs.conflictPolicy)];
  const nameInput = `<input class="ik-field__control" type="text" id="pref-device-name" name="deviceName" value="${escapeText(prefs.deviceName)}">`;
  const device = [row('text', 'deviceName', 'pref-device-name', 'Device name', nameInput, false)];
  const actions = [
    '<button class="ik-button" data-kit="button" data-kind="secondary" type="reset" name="discard">Discard</button>',
    '<button class="ik-button" data-kit="button" data-kind="primary" type="submit" name="save">Save</button>',
  ];
  return [
    '<form class="prefs" method="post">',
    '<h1 class="prefs__title">Sync preferences</h1>',
    section('prefs-sync', 'Sync', sync),
    section('prefs-conflicts', 'Conflicts', conflicts),
    section('prefs-device', 'Device', device),
    `<div class="prefs__actions">${actions.join('')}</div>`,
    '</form>',
  ].join('');
}

/** Returns the page for the stored preferences. */
export function loadPage() {
  return renderPreferencesPage(readPreferences());
}

/** Saves the preferences of a submitted form and returns the page for the stored preferences. */
export function submitPreferences(form) {
  return renderPreferencesPage(writePreferences(parseForm(form)));
}
