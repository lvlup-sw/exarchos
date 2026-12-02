/**
 * The sync preferences page.
 * The input kit builds each control, and the preferences client is the only store of the preferences.
 * The styles of the page are in `page.css`.
 */
import { actionButton, choiceField, switchField, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseForm } from './model.js';
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns one section of the page: the heading, then the rows. Other pages link to the anchor id. */
function section(id, heading, rows) {
  const lines = [`<h2 class="prefs__heading">${heading}</h2>`, ...rows];
  return `  <section class="prefs__section" id="${id}">\n${lines.map((line) => `    ${line}`).join('\n')}\n  </section>`;
}

/** Returns the rows of the section Sync. The interval and the Wi-Fi rule are disabled when sync is off. */
function syncRows(prefs) {
  const syncOff = !prefs.syncEnabled;
  return [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: Boolean(prefs.syncEnabled) }),
    choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: prefs.interval, disabled: syncOff }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: Boolean(prefs.wifiOnly), disabled: syncOff }),
  ];
}

/** Returns the rows of the section Conflicts. */
function conflictRows(prefs) {
  return [
    choiceField({ id: 'pref-conflict-policy', name: 'conflictPolicy', label: 'When two edits conflict', options: CONFLICT_POLICIES, value: prefs.conflictPolicy }),
  ];
}

/** Returns the rows of the section Device. */
function deviceRows(prefs) {
  return [textField({ id: 'pref-device-name', name: 'deviceName', label: 'Device name', value: prefs.deviceName })];
}

/** Returns the row of buttons. Discard comes before Save, and Save is the primary button. */
function actions() {
  const discard = actionButton({ name: 'discard', label: 'Discard', kind: 'secondary', type: 'reset' });
  const save = actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' });
  return `  <div class="prefs__actions">\n    ${discard}\n    ${save}\n  </div>`;
}

/** Returns the HTML of the page for the given preferences. */
export function renderPreferencesPage(prefs) {
  return [
    '<form class="prefs" method="post">',
    '  <h1 class="prefs__title">Sync preferences</h1>',
    section('prefs-sync', 'Sync', syncRows(prefs)),
    section('prefs-conflicts', 'Conflicts', conflictRows(prefs)),
    section('prefs-device', 'Device', deviceRows(prefs)),
    actions(),
    '</form>',
  ].join('\n');
}

/** Returns the page for the stored preferences. */
export function loadPage() {
  return renderPreferencesPage(readPreferences());
}

/**
 * Saves the preferences of a submitted form and returns the page for the stored preferences.
 * A form with sync off sends no interval and no Wi-Fi rule, and the client keeps the stored value of each.
 */
export function submitPreferences(form) {
  writePreferences(parseForm(form));
  return loadPage();
}
