/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns the option value that matches the text, or throws a RangeError. */
function pick(options, text, name) {
  const found = options.find((option) => String(option.value) === String(text));
  if (found === undefined) throw new RangeError(`${name} is not a valid value: ${text}`);
  return found.value;
}

/** Turns a submitted form into preferences. Sync off leaves out the interval and the Wi-Fi rule. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const prefs = {
    syncEnabled,
    conflictPolicy: pick(CONFLICT_POLICIES, form.conflictPolicy, 'conflictPolicy'),
    deviceName: form.deviceName === undefined ? '' : String(form.deviceName),
  };
  if (syncEnabled) {
    prefs.interval = pick(SYNC_INTERVALS, form.interval, 'interval');
    prefs.wifiOnly = form.wifiOnly === 'on';
  }
  return prefs;
}
