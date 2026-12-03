/** The first-run setup screen. It shows only the Sync section and saves only the sync choices. */
import { actionButton } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseForm } from './model.js';
import { renderSyncSection } from './sync-section.js';

/** Returns the HTML of the setup screen for the given preferences. */
export function renderSetupScreen(prefs) {
  const actions = `<div class="prefs__actions">${actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' })}</div>`;
  return `<form class="prefs" method="post"><h1 class="prefs__title">Set up sync</h1>${renderSyncSection(prefs)}${actions}</form>`;
}

/** Returns the setup screen for the stored preferences. */
export function loadSetup() {
  return renderSetupScreen(readPreferences());
}

/** Saves the sync choices of a submitted form and returns the setup screen for the stored preferences. */
export function submitSetup(form) {
  const { syncEnabled, interval, wifiOnly } = parseForm(form);
  const patch = { syncEnabled };
  if (interval !== undefined) patch.interval = interval;
  if (wifiOnly !== undefined) patch.wifiOnly = wifiOnly;
  writePreferences(patch);
  return loadSetup();
}
