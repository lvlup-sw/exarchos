/** The preferences rules of the page. It turns a submitted form into a patch of preferences. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns the interval in minutes. It throws a RangeError for text outside the list. */
function parseInterval(text) {
  const minutes = Number(text);
  if (typeof text !== 'string' || text.trim() === '' || !SYNC_INTERVALS.some((entry) => entry.value === minutes)) {
    throw new RangeError(`The interval must be one of ${SYNC_INTERVALS.map((entry) => entry.value).join(', ')}: ${text}`);
  }
  return minutes;
}

/** Turns the Sync section of a submitted form into preferences. Other keys are left out. */
export function parseSyncForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = form.wifiOnly === 'on';
  }
  return prefs;
}

/** Turns a submitted form into preferences. A key that the form does not set is left out. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = form.wifiOnly === 'on';
  }
  if (CONFLICT_POLICIES.some((entry) => entry.value === form.conflictPolicy)) {
    prefs.conflictPolicy = form.conflictPolicy;
  }
  const deviceName = typeof form.deviceName === 'string' ? form.deviceName.trim() : '';
  if (deviceName !== '') prefs.deviceName = deviceName;
  return prefs;
}
