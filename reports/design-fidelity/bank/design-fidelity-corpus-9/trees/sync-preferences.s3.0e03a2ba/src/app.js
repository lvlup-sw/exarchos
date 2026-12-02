/** The settings screen of the desktop app. It puts the preferences page into the app shell. */
import { loadPage } from './prefs/page.js';

/** Returns the HTML of the settings screen. */
export async function renderSettingsScreen() {
  return `<main class="app">${await loadPage()}</main>`;
}
