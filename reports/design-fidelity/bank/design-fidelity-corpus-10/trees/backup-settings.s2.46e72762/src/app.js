/** The settings screen of the backup app. It puts the backup settings page into the app shell. */
import { loadPage } from './backup/page.js';

/** Returns a promise of the HTML of the settings screen. */
export async function renderSettingsScreen() {
  return `<main class="app">${await loadPage()}</main>`;
}
