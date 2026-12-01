/** The sync preferences page. The input kit builds each control, and the preferences client holds the stored values. */
import * as kit from '#input-kit';
import * as client from '#prefs-client';

import { parseForm } from './model.js';
import * as options from './options.js';

/** Returns the rows of the section Sync. With sync off, the two rows after the first switch are disabled. */
function syncRows(prefs) {
  const disabled = prefs.syncEnabled === false;
  return [
    kit.switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: prefs.syncEnabled }),
    kit.choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: options.SYNC_INTERVALS, value: prefs.interval, disabled }),
    kit.switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: prefs.wifiOnly, disabled }),
  ].join('\n    ');
}

/** Returns the HTML of the page for the given preferences. */
export function renderPreferencesPage(prefs) {
  return `<form class="prefs" method="post">
  <h1 class="prefs__title">Sync preferences</h1>
  <section class="prefs__section" id="prefs-sync">
    <h2 class="prefs__heading">Sync</h2>
    ${syncRows(prefs)}
  </section>
  <section class="prefs__section" id="prefs-conflicts">
    <h2 class="prefs__heading">Conflicts</h2>
    ${kit.choiceField({ id: 'pref-conflict-policy', name: 'conflictPolicy', label: 'When two edits conflict', options: options.CONFLICT_POLICIES, value: prefs.conflictPolicy })}
  </section>
  <section class="prefs__section" id="prefs-device">
    <h2 class="prefs__heading">Device</h2>
    ${kit.textField({ id: 'pref-device-name', name: 'deviceName', label: 'Device name', value: prefs.deviceName })}
  </section>
  <div class="prefs__actions">
    ${kit.actionButton({ name: 'discard', label: 'Discard', type: 'reset' })}
    ${kit.actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' })}
  </div>
</form>`;
}

/** Returns a promise of the page for the stored preferences. */
export async function loadPage() {
  return renderPreferencesPage(await client.readPreferences());
}

/** Saves the preferences of a submitted form. It returns a promise of the page for the stored preferences. */
export async function submitPreferences(form) {
  await client.writePreferences(parseForm(form));
  return loadPage();
}
