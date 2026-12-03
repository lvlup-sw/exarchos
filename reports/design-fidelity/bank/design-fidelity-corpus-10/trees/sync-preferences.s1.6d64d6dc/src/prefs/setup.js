/** The first-run setup screen. It shows only the Sync section of the preferences page. */
import { actionButton } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';
import { parseSyncForm } from './model.js';
import { renderSyncSection } from './sync-section.js';

/** Returns the HTML of the setup screen for the given preferences. */
export function renderSetupScreen(prefs) {
  const save = actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' });
  return `<form class="prefs" method="post">${renderSyncSection(prefs)}<div class="prefs__actions">${save}</div></form>`;
}

/** Returns the setup screen for the stored preferences. */
export function loadSetup() {
  return renderSetupScreen(readPreferences());
}

/** Saves only the sync choices of a submitted form and returns the setup screen for the stored preferences. */
export function submitSetup(form) {
  writePreferences(parseSyncForm(form));
  return loadSetup();
}
