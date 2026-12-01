/** The sync preferences page. The three functions are not written yet. */

/** Returns the HTML of the page for the given preferences. */
export function renderPreferencesPage(prefs) {
  throw new Error(`renderPreferencesPage is not written yet: ${prefs.deviceName}`);
}

/** Returns the page for the stored preferences. */
export function loadPage() {
  throw new Error('loadPage is not written yet');
}

/** Saves the preferences of a submitted form and returns the page for the stored preferences. */
export function submitPreferences(form) {
  throw new Error(`submitPreferences is not written yet: ${Object.keys(form).join(', ')}`);
}
