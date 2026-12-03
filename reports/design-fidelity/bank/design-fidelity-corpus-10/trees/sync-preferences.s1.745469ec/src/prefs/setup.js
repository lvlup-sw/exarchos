/** The first-run setup screen. It shows only the Sync section and saves only the sync choices. */
import { actionButton } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';
import { parseSyncForm } from './model.js';
import { syncSection } from './sync-section.js';

/** Returns the HTML of the setup screen for the given preferences. */
export function renderSetupScreen(prefs) {
  const save = actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' });
  return [
    '<form class="prefs" method="post">',
    '<h1 class="prefs__title">Set up sync</h1>',
    syncSection(prefs),
    `<div class="prefs__actions">${save}</div>`,
    '</form>',
  ].join('');
}

/** Returns the setup screen for the stored preferences. */
export function loadSetup() {
  return renderSetupScreen(readPreferences());
}

/** Saves the sync choices of a submitted form and returns the setup screen for the stored preferences. */
export function submitSetup(form) {
  writePreferences(parseSyncForm(form));
  return loadSetup();
}
