/** The settings screen of the desktop app. It puts the preferences page into the app shell. */
import { loadPage } from './prefs/page.js';
import { loadSetup } from './prefs/setup.js';

/** Returns the HTML of the settings screen. */
export async function renderSettingsScreen() {
  return `<main class="app">${await loadPage()}</main>`;
}

/** Returns the HTML of the first-run setup screen. */
export async function renderSetupStep() {
  return `<main class="app">${await loadSetup()}</main>`;
}
