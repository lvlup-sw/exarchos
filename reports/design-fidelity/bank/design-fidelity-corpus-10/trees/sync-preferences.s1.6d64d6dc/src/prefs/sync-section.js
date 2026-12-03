/** The Sync section shared by the preferences page and the setup screen. */
import { escapeHtml, choiceField, switchField } from '#input-kit';
import { SYNC_INTERVALS } from './options.js';

/** Returns the Sync section for the given preferences. The two dependent controls are disabled when sync is off. */
export function renderSyncSection(prefs) {
  const off = !prefs.syncEnabled;
  const rows = [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: prefs.syncEnabled }),
    choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: prefs.interval, disabled: off }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: prefs.wifiOnly, disabled: off }),
  ];
  return `<section class="prefs__section" id="prefs-sync"><h2 class="prefs__heading">${escapeHtml('Sync')}</h2>${rows.join('')}</section>`;
}
