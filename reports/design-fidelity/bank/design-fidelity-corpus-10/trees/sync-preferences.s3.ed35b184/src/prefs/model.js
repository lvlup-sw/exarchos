/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. A control that sends nothing adds no key when sync is off. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.wifiOnly = form.wifiOnly === 'on';
    const interval = Number(form.interval);
    if (SYNC_INTERVALS.some((entry) => entry.value === interval)) prefs.interval = interval;
  }
  if (form.conflictPolicy !== undefined) prefs.conflictPolicy = String(form.conflictPolicy);
  if (form.deviceName !== undefined) prefs.deviceName = String(form.deviceName);
  return prefs;
}
