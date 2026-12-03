/** The backup settings page. It loads the stored settings and saves a submitted form. */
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
  const patch = readForm(form, locked);
  return renderBackupPage(await saveSettings(patch));
}
