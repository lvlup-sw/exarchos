/** The sync preferences page. It builds each control with the input kit. */
import { actionButton, choiceField, escapeHtml, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';
import { parseForm } from './model.js';
import { CONFLICT_POLICIES } from './options.js';
import { renderSyncSection } from './sync-section.js';

/** Returns one section with its anchor id, its heading and its rows. */
function section(id, heading, rows) {
  return `<section class="prefs__section" id="${id}"><h2 class="prefs__heading">${escapeHtml(heading)}</h2>${rows.join('')}</section>`;
}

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
    renderSyncSection(prefs),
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
