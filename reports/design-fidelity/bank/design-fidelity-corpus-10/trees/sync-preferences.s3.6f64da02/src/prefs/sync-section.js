/** The Sync section of the preferences. The preferences page and the setup screen both use it. */
import { choiceField, switchField } from '#input-kit';

import { SYNC_INTERVALS } from './options.js';

/** Returns the stored value when the list holds it, and the first value of the list if not. */
function knownValue(options, value) {
  return options.some((option) => String(option.value) === String(value)) ? value : options[0].value;
}

/** Returns the Sync section with its heading and three rows. The two rows in use only with sync on are disabled when sync is off. */
export function renderSyncSection(prefs) {
  const off = !prefs.syncEnabled;
  const rows = [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: prefs.syncEnabled }),
    choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: knownValue(SYNC_INTERVALS, prefs.interval), disabled: off }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: Boolean(prefs.wifiOnly), disabled: off }),
  ];
  return `<section class="prefs__section" id="prefs-sync"><h2 class="prefs__heading">Sync</h2>${rows.join('')}</section>`;
}
