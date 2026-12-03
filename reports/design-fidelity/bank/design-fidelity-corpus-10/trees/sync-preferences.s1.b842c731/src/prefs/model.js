/** The preferences rules of the page. It turns a submitted form into preferences. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Returns the value of the list entry that holds the text, or throws a RangeError when none does. */
function pick(entries, text, name) {
  const match = entries.find((entry) => String(entry.value) === String(text));
  if (!match) throw new RangeError(`${name} is not one of the offered values: ${text}`);
  return match.value;
}

/** Turns a submitted form into preferences. With sync off, the interval and the Wi-Fi rule are left out. */
export function parseForm(form) {
  const syncEnabled = form.syncEnabled === 'on';
  const conflictPolicy = pick(CONFLICT_POLICIES, form.conflictPolicy, 'conflictPolicy');
  const deviceName = String(form.deviceName ?? '');
  if (!syncEnabled) return { syncEnabled, conflictPolicy, deviceName };
  const interval = pick(SYNC_INTERVALS, form.interval, 'interval');
  return { syncEnabled, interval, wifiOnly: form.wifiOnly === 'on', conflictPolicy, deviceName };
}
