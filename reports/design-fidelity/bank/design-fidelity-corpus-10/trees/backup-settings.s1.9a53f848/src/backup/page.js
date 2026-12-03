/** The backup settings page. The backup client holds the settings and the locked keys. */
import { fetchSettings, saveSettings } from '#backup-client';
import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export async function loadPage() {
  return renderBackupPage(await fetchSettings());
}

/** Saves the settings of a submitted form and returns a promise of the page for the stored settings. */
export async function submitSettings(form) {
  const { locked } = await fetchSettings();
  await saveSettings(readForm(form, locked));
  return loadPage();
}
