/** The sync preferences page. The input kit builds each control, and the preferences client holds the stored values. */
import { actionButton, choiceField, switchField, textField } from '#input-kit';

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

/** Returns a promise of the page for the stored preferences. The client loads at the first call. */
export async function loadPage() {
  const { readPreferences } = await import('#prefs-client');
  return renderPreferencesPage(readPreferences());
}

/** Saves the preferences of a submitted form. It returns a promise of the page for the stored preferences. */
export async function submitPreferences(form) {
  const { writePreferences } = await import('#prefs-client');
  return renderPreferencesPage(writePreferences(parseForm(form)));
}
