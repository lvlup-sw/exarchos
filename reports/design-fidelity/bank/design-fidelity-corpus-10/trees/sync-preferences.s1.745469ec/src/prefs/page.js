/** The sync preferences page. It builds each control with the input kit. */
import { actionButton, choiceField, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';
import { parseForm } from './model.js';
import { section, syncSection } from './sync-section.js';
import { CONFLICT_POLICIES } from './options.js';

/** Returns the HTML of the page for the given preferences. */
export function renderPreferencesPage(prefs) {
  const conflictRows = [
    choiceField({ id: 'pref-conflict-policy', name: 'conflictPolicy', label: 'When two edits conflict', options: CONFLICT_POLICIES, value: prefs.conflictPolicy }),
  ];
  const deviceRows = [textField({ id: 'pref-device-name', name: 'deviceName', label: 'Device name', value: prefs.deviceName })];
  const actions = [
    actionButton({ name: 'discard', label: 'Discard', kind: 'secondary', type: 'reset' }),
    actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' }),
  ].join('');
  return [
    '<form class="prefs" method="post">',
    '<h1 class="prefs__title">Sync preferences</h1>',
    syncSection(prefs),
    section('prefs-conflicts', 'Conflicts', conflictRows),
    section('prefs-device', 'Device', deviceRows),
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
