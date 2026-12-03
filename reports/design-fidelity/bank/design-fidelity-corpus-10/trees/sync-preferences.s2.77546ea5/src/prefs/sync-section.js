/** The Sync section of the preferences. The preferences page and the setup screen both use it. */
import { choiceField, switchField } from '#input-kit';
import { SYNC_INTERVALS } from './options.js';

/** Returns the HTML of the Sync section for the given preferences. */
export function renderSyncSection(prefs) {
  const off = !prefs.syncEnabled;
  const rows = [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: prefs.syncEnabled }),
    choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: prefs.interval, disabled: off }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: prefs.wifiOnly, disabled: off }),
  ];
  return `<section class="prefs__section" id="prefs-sync"><h2 class="prefs__heading">Sync</h2>${rows.join('')}</section>`;
}
