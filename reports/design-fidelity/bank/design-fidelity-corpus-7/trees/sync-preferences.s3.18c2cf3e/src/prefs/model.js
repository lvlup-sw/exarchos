/** The preferences rules of the page. */
import { SYNC_INTERVALS } from './options.js';

/** Returns true when the form holds the switch in the on state. */
function isOn(value) {
  return value === 'on';
}

/** Returns the interval of the form in minutes. It throws a RangeError for a value that is not a choice. */
function parseInterval(raw) {
  const text = raw === undefined || raw === null ? '' : String(raw).trim();
  const minutes = text === '' ? Number.NaN : Number(text);
  if (!SYNC_INTERVALS.some((entry) => entry.value === minutes)) {
    throw new RangeError(`interval is not one of ${SYNC_INTERVALS.map((entry) => entry.value).join(', ')}: ${text}`);
  }
  return minutes;
}

/** Turns a submitted form into preferences. */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  prefs.conflictPolicy = form.conflictPolicy;
  prefs.deviceName = form.deviceName;
  return prefs;
}
