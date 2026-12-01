/**
 * The sync preferences page.
 * The input kit builds each control, and the preferences client is the only store of the preferences.
 * The styles of the page are in `page.css`.
 */
import { actionButton, choiceField, switchField, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseForm } from './model.js';
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns one section of the page: the anchor id, the heading, then the rows. */
function section(id, heading, rows) {
  const lines = [`<h2 class="prefs__heading">${heading}</h2>`, ...rows].map((line) => `    ${line}`);
  return `  <section class="prefs__section" id="${id}">\n${lines.join('\n')}\n  </section>`;
}

/** Returns the section Sync. The interval and the Wi-Fi rule are disabled when sync is off. */
function syncSection(prefs) {
  const disabled = !prefs.syncEnabled;
  return section('prefs-sync', 'Sync', [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: Boolean(prefs.syncEnabled) }),
    choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: prefs.interval, disabled }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: Boolean(prefs.wifiOnly), disabled }),
  ]);
}

/** Returns the section Conflicts. */
function conflictsSection(prefs) {
  return section('prefs-conflicts', 'Conflicts', [
    choiceField({
      id: 'pref-conflict-policy',
      name: 'conflictPolicy',
      label: 'When two edits conflict',
      options: CONFLICT_POLICIES,
      value: prefs.conflictPolicy,
    }),
  ]);
}

/** Returns the section Device. */
function deviceSection(prefs) {
  return section('prefs-device', 'Device', [
    textField({ id: 'pref-device-name', name: 'deviceName', label: 'Device name', value: prefs.deviceName ?? '' }),
  ]);
}

/** Returns the row of buttons. Discard comes before Save, and Save is the primary button. */
function actions() {
  const buttons = [
    actionButton({ name: 'discard', label: 'Discard', kind: 'secondary', type: 'reset' }),
    actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' }),
  ].map((button) => `    ${button}`);
  return `  <div class="prefs__actions">\n${buttons.join('\n')}\n  </div>`;
}

/** Returns the HTML of the page for the given preferences. */
export function renderPreferencesPage(prefs) {
  return [
    '<form class="prefs" method="post">',
    '  <h1 class="prefs__title">Sync preferences</h1>',
    syncSection(prefs),
    conflictsSection(prefs),
    deviceSection(prefs),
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
 * A form that is not valid throws before the save, and the stored preferences do not change.
 */
export function submitPreferences(form) {
  writePreferences(parseForm(form));
  return loadPage();
}
