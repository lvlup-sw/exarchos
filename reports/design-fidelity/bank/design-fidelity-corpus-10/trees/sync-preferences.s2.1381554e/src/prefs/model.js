/** The preferences rules of the page. It turns a submitted form into preferences. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns true only for the exact text `on`. */
function isOn(value) {
  return value === 'on';
}

/** Returns the entry value that has the given text, or throws a RangeError. */
function pick(entries, text, name) {
  const entry = entries.find((item) => typeof text === 'string' && String(item.value) === text);
  if (entry === undefined) throw new RangeError(`${name} is not an allowed value: ${String(text)}`);
  return entry.value;
}

/** Returns the trimmed device name, or throws a RangeError when it is not text or is empty. */
function pickName(text) {
  const name = typeof text === 'string' ? text.trim() : '';
  if (name === '') throw new RangeError('deviceName is empty');
  return name;
}

/** Turns a submitted form into preferences. A form with sync off has no interval and no wifiOnly. */
export function parseForm(form) {
  const syncEnabled = isOn(form.syncEnabled);
  const prefs = { syncEnabled };
  if (syncEnabled) {
    prefs.interval = pick(SYNC_INTERVALS, form.interval, 'interval');
    prefs.wifiOnly = isOn(form.wifiOnly);
  }
  prefs.conflictPolicy = pick(CONFLICT_POLICIES, form.conflictPolicy, 'conflictPolicy');
  prefs.deviceName = pickName(form.deviceName);
  return prefs;
}
