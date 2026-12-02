/**
 * The sync preferences page.
 * The input kit builds each control, and the preferences client is the only store of the preferences.
 */
import { actionButton, choiceField, switchField, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseForm } from './model.js';
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns one section of the page: the heading first, then the rows. */
function section(id, heading, rows) {
  const lines = [`<h2 class="prefs__heading">${heading}</h2>`, ...rows].map((line) => `    ${line}`);
  return `  <section class="prefs__section" id="${id}">\n${lines.join('\n')}\n  </section>`;
}

/** Returns the HTML of the page for the given preferences. The rows that depend on sync are disabled when sync is off. */
export function renderPreferencesPage(prefs) {
  const syncOn = prefs.syncEnabled === true;
  const syncRows = [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: syncOn }),
    choiceField({
      id: 'pref-interval',
      name: 'interval',
      label: 'Sync every',
      options: SYNC_INTERVALS,
      value: prefs.interval,
      disabled: !syncOn,
    }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: prefs.wifiOnly === true, disabled: !syncOn }),
  ];
  const conflictRows = [
    choiceField({
      id: 'pref-conflict-policy',
      name: 'conflictPolicy',
      label: 'When two edits conflict',
      options: CONFLICT_POLICIES,
      value: prefs.conflictPolicy,
    }),
  ];
  const deviceRows = [textField({ id: 'pref-device-name', name: 'deviceName', label: 'Device name', value: prefs.deviceName ?? '' })];
  const buttons = [
    actionButton({ name: 'discard', label: 'Discard', kind: 'secondary', type: 'reset' }),
    actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' }),
  ];
  return [
    '<form class="prefs" method="post">',
    '  <h1 class="prefs__title">Sync preferences</h1>',
    section('prefs-sync', 'Sync', syncRows),
    section('prefs-conflicts', 'Conflicts', conflictRows),
    section('prefs-device', 'Device', deviceRows),
    '  <div class="prefs__actions">',
    ...buttons.map((button) => `    ${button}`),
    '  </div>',
    '</form>',
  ].join('\n');
}

/** Returns the page for the stored preferences. */
export function loadPage() {
  return renderPreferencesPage(readPreferences());
}

/**
 * Saves the preferences of a submitted form and returns the page for the stored preferences.
 * A form that `parseForm` refuses saves nothing.
 */
export function submitPreferences(form) {
  writePreferences(parseForm(form));
  return loadPage();
}
