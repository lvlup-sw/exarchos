/** The sync preferences page. The prefs client is the only store of the preferences. */
import { actionButton, choiceField, switchField, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseForm } from './model.js';
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns the HTML of the page for the given preferences. */
export function renderPreferencesPage(prefs) {
  const syncOff = !prefs.syncEnabled;
  const sync = [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: Boolean(prefs.syncEnabled) }),
    choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: prefs.interval, disabled: syncOff }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: Boolean(prefs.wifiOnly), disabled: syncOff }),
  ].join('');
  const conflicts = choiceField({
    id: 'pref-conflict-policy',
    name: 'conflictPolicy',
    label: 'When two edits conflict',
    options: CONFLICT_POLICIES,
    value: prefs.conflictPolicy,
  });
  const device = textField({ id: 'pref-device-name', name: 'deviceName', label: 'Device name', value: prefs.deviceName ?? '' });
  const actions = [
    actionButton({ name: 'discard', label: 'Discard', kind: 'secondary', type: 'reset' }),
    actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' }),
  ].join('');
  return [
    '<form class="prefs" method="post">',
    '<h1 class="prefs__title">Sync preferences</h1>',
    `<section class="prefs__section" id="prefs-sync"><h2 class="prefs__heading">Sync</h2>${sync}</section>`,
    `<section class="prefs__section" id="prefs-conflicts"><h2 class="prefs__heading">Conflicts</h2>${conflicts}</section>`,
    `<section class="prefs__section" id="prefs-device"><h2 class="prefs__heading">Device</h2>${device}</section>`,
    `<div class="prefs__actions">${actions}</div>`,
    '</form>',
  ].join('');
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
