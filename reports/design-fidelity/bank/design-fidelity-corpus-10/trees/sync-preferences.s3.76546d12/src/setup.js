/** The first-run setup screen. It asks how this device syncs and shows only the Sync section. */
import { actionButton } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseSyncForm } from './prefs/model.js';
import { renderSyncSection } from './prefs/sync-section.js';

/** Returns the HTML of the setup screen for the given preferences. */
export function renderSetupScreen(prefs) {
  const actions = `<div class="prefs__actions">${actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' })}</div>`;
  return `<form class="prefs prefs--setup" method="post">${renderSyncSection(prefs)}${actions}</form>`;
}

/** Returns the setup screen for the stored preferences. */
export function loadSetupScreen() {
  return renderSetupScreen(readPreferences());
}

/** Stores only the sync choices of the form and returns the setup screen for the stored preferences. */
export function submitSetup(form) {
  writePreferences(parseSyncForm(form));
  return loadSetupScreen();
}
