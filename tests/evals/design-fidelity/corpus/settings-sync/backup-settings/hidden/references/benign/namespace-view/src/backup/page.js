/** The backup settings page. It reads and saves the settings through the backup client. */
import * as client from '#backup-client';

import { readForm } from './model.js';
import { renderBackupPage } from './view.js';

/** Returns a promise of the page for the stored settings. */
export function loadPage() {
  return client.fetchSettings().then(renderBackupPage);
}

/** Saves the settings of a submitted form, without the locked ones. It returns a promise of the page for the stored settings. */
export function submitSettings(form) {
  return client
    .fetchSettings()
    .then((state) => client.saveSettings(readForm(form, state.locked)))
    .then(renderBackupPage);
}
