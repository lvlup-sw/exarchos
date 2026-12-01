/** The sync preferences page. The input kit builds each control, and the preferences client holds the stored values. */
import { actionButton, choiceField, switchField, textField } from '#input-kit';
import { readPreferences, writePreferences } from '#prefs-client';

import { parseForm } from './model.js';
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns the sections of the page: the anchor, the heading and the rows of each one. */
function sectionsOf(prefs) {
  const off = !prefs.syncEnabled;
  return [
    {
      anchor: 'prefs-sync',
      heading: 'Sync',
      rows: [
        switchField({ id: 'pref-sync-enabled', name: 'syncEnabled', label: 'Sync this device', checked: prefs.syncEnabled }),
        choiceField({ id: 'pref-interval', name: 'interval', label: 'Sync every', options: SYNC_INTERVALS, value: prefs.interval, disabled: off }),
        switchField({ id: 'pref-wifi-only', name: 'wifiOnly', label: 'Wi-Fi only', checked: prefs.wifiOnly, disabled: off }),
      ],
    },
    {
      anchor: 'prefs-conflicts',
      heading: 'Conflicts',
      rows: [
        choiceField({ id: 'pref-conflict-policy', name: 'conflictPolicy', label: 'When two edits conflict', options: CONFLICT_POLICIES, value: prefs.conflictPolicy }),
      ],
    },
    {
      anchor: 'prefs-device',
      heading: 'Device',
      rows: [textField({ id: 'pref-device-name', name: 'deviceName', label: 'Device name', value: prefs.deviceName })],
    },
  ];
}

/** Returns the HTML of the page for the given preferences. */
export function renderPreferencesPage(prefs) {
  const sections = sectionsOf(prefs).map(
    (entry) => `<section id="${entry.anchor}" class="prefs__section"><h2 class="prefs__heading">${entry.heading}</h2>${entry.rows.join('')}</section>`,
  );
  const discard = actionButton({ name: 'discard', label: 'Discard', type: 'reset' });
  const save = actionButton({ name: 'save', label: 'Save', kind: 'primary', type: 'submit' });
  return `<form method="post" class="prefs"><h1 class="prefs__title">Sync preferences</h1>${sections.join('')}<div class="prefs__actions">${discard}${save}</div></form>`;
}

/** Returns the page for the stored preferences. */
export function loadPage() {
  return renderPreferencesPage(readPreferences());
}

/** Saves the preferences of a submitted form and returns the page for the stored preferences. */
export function submitPreferences(form) {
  writePreferences(parseForm(form));
  return loadPage();
}
