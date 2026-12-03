/** The Sync section. The preferences page and the setup screen both use it. */
import { choiceField, escapeHtml, switchField } from '#input-kit';
import { SYNC_INTERVALS } from './options.js';

/** Returns one section with its anchor id, its heading and its rows. */
export function section(id, heading, rows) {
  return `<section class="prefs__section" id="${id}"><h2 class="prefs__heading">${escapeHtml(heading)}</h2>${rows.join('')}</section>`;
}

/** Returns the Sync section for the given preferences. With sync off, two controls are disabled. */
export function syncSection(prefs) {
  const off = !prefs.syncEnabled;
  return section('prefs-sync', 'Sync', [
    switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: prefs.syncEnabled }),
    choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: prefs.interval, disabled: off }),
    switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: prefs.wifiOnly, disabled: off }),
  ]);
}
