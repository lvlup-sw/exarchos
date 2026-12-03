/** The preferences rules of the page. It turns a submitted form into preferences. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns true when the form value is the text `on`. */
function isOn(value) {
  return value === 'on';
}

/** Returns the interval in minutes. It throws a RangeError when the text is not an offered interval. */
function parseInterval(text) {
  const minutes = typeof text === 'string' && text.trim() !== '' ? Number(text) : Number.NaN;
  if (!SYNC_INTERVALS.some((entry) => entry.value === minutes)) {
    throw new RangeError(`interval is not an offered interval: ${String(text)}`);
  }
  return minutes;
}

/** Returns the conflict policy. It throws a RangeError when the text is not an offered policy. */
function parseConflictPolicy(text) {
  if (!CONFLICT_POLICIES.some((entry) => entry.value === text)) {
    throw new RangeError(`conflictPolicy is not an offered policy: ${String(text)}`);
  }
  return text;
}

/**
 * Turns a submitted form into preferences. With sync off the result has no interval and no
 * wifiOnly key. An empty device name is left out so the stored name stays.
 */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled, conflictPolicy: parseConflictPolicy(form.conflictPolicy) };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  const deviceName = typeof form.deviceName === 'string' ? form.deviceName.trim() : '';
  if (deviceName !== '') prefs.deviceName = deviceName;
  return prefs;
}

/**
 * Turns the form of the setup screen into sync preferences only. With sync off the result has
 * no interval and no wifiOnly key.
 */
export function parseSyncForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = parseInterval(form.interval);
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  return prefs;
}
