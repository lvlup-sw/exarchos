/** The backup settings page. It reads and saves through the backup client, which is the only store of the settings. */
import { fetchSettings, saveSettings } from '#backup-client';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  const { values, locked } = await fetchSettings();
  return renderBackupPage({ values, locked });
}

/** Saves the settings of a submitted form, without the locked ones, and returns a promise of the page for the stored settings. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  const stored = await saveSettings(readForm(form, locked));
  return renderBackupPage({ values: stored.values, locked: stored.locked });
}
