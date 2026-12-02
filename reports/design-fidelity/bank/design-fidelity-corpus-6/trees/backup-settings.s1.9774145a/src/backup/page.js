/** The backup settings page. It reads and saves the settings with the backup client, the only store of the settings. */
import { fetchSettings, saveSettings } from '#backup-client';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form, without the locked ones, and returns a promise of the page for the stored settings. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  return renderBackupPage(await saveSettings(readForm(form, locked)));
}
