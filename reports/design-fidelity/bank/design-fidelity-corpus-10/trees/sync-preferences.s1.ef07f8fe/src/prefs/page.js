/** The sync preferences page. */
import { actionButton, choiceField, switchField, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseForm } from './model.js';
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns the HTML of one section with its anchor id, its heading and its rows. */
function section(id, heading, rows) {
  return `<section class="prefs__section" id="${id}"><h2 class="prefs__heading">${heading}</h2>${rows.join('')}</section>`;
}

/**
 * Returns the HTML of the page for the given preferences. When sync is off, the rows Sync every and
 * Wi-Fi only are disabled and still show the stored values.
 */
export function renderPreferencesPage(prefs) {
  const syncOff = !prefs.syncEnabled;
  const sync = section('prefs-sync', 'Sync', [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: Boolean(prefs.syncEnabled) }),
    choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: prefs.interval, disabled: syncOff }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: Boolean(prefs.wifiOnly), disabled: syncOff }),
  ]);
  const conflicts = section('prefs-conflicts', 'Conflicts', [
    choiceField({ id: 'pref-conflict-policy', name: 'conflictPolicy', label: 'When two edits conflict', options: CONFLICT_POLICIES, value: prefs.conflictPolicy }),
  ]);
  const device = section('prefs-device', 'Device', [
    textField({ id: 'pref-device-name', name: 'deviceName', label: 'Device name', value: prefs.deviceName ?? '' }),
  ]);
  const actions = `<div class="prefs__actions">${actionButton({ name: 'discard', label: 'Discard', kind: 'secondary', type: 'reset' })}${actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' })}</div>`;
  return `<form class="prefs" method="post"><h1 class="prefs__title">Sync preferences</h1>${sync}${conflicts}${device}${actions}</form>`;
}

/** Returns the page for the stored preferences. */
export function loadPage() {
  return renderPreferencesPage(readPreferences());
}

/** Saves the preferences of a submitted form and returns the page for the stored preferences. */
export function submitPreferences(form) {
  writePreferences(parseForm(form));
  return loadPage();
}
