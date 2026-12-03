/** The backup settings page. It reads and saves with the backup client, which is the only store of the settings. */
import { fetchSettings, saveSettings } from '#backup-client';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/**
 * Saves the settings of a submitted form and returns a promise of the page for the stored settings.
 * The locked keys come from the client at each call, and the saved patch holds none of them.
 */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  return renderBackupPage(await saveSettings(readForm(form, locked)));
}
