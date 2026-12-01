/** The sync preferences page. The input kit builds each control, the preferences client holds the stored values, and a save gives a confirmation. */
import { actionButton, choiceField, switchField, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseForm } from './model.js';
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns one section of the page: its anchor, its heading and its rows. */
function section(id, heading, rows) {
  return `<section class="prefs__section" id="${id}"><h2 class="prefs__heading">${heading}</h2>${rows.join('')}</section>`;
}

/** Returns the HTML of the page for the given preferences. With sync off, the two rows that depend on sync are disabled. */
export function renderPreferencesPage(prefs) {
  const paused = !prefs.syncEnabled;
  const sync = [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: prefs.syncEnabled }),
    choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: prefs.interval, disabled: paused }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: prefs.wifiOnly, disabled: paused }),
  ];
  const conflicts = [
    choiceField({ id: 'pref-conflict-policy', name: 'conflictPolicy', label: 'When two edits conflict', options: CONFLICT_POLICIES, value: prefs.conflictPolicy }),
  ];
  const device = [textField({ id: 'pref-device-name', name: 'deviceName', label: 'Device name', value: prefs.deviceName })];
  const actions = [
    actionButton({ name: 'discard', label: 'Discard', type: 'reset' }),
    actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' }),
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

/** Returns the confirmation of a save: a title and the stored device name in a field that takes no input. */
function renderSaved(prefs) {
  const name = textField({ id: 'pref-saved-device-name', name: 'savedDeviceName', label: 'Saved for the device', value: prefs.deviceName, disabled: true });
  return `<section class="prefs-saved"><h1 class="prefs-saved__title">Preferences saved</h1>${name}</section>`;
}

/** Saves the preferences of a submitted form and returns a confirmation, not the page for the stored preferences. */
export function submitPreferences(form) {
  return renderSaved(writePreferences(parseForm(form)));
}
