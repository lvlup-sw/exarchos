/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. A disabled control sends nothing, so its key is left out. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.wifiOnly = form.wifiOnly === 'on';
    const interval = Number(form.interval);
    if (SYNC_INTERVALS.some((entry) => entry.value === interval)) prefs.interval = interval;
  }
  if (form.conflictPolicy !== undefined && CONFLICT_POLICIES.some((entry) => entry.value === form.conflictPolicy)) {
    prefs.conflictPolicy = form.conflictPolicy;
  }
  if (form.deviceName !== undefined) prefs.deviceName = String(form.deviceName);
  return prefs;
}
