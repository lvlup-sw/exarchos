/** The preferences rules of the page. */
import { CONFLICT_POLICIES, SYNC_INTERVALS } from './options.js';

/** Turns a submitted form into preferences. A disabled control sends nothing, so its key stays out. */
export function parseForm(form) {
  const prefs = { syncEnabled: form.syncEnabled === 'on' };
  if (prefs.syncEnabled) {
    const interval = SYNC_INTERVALS.find((entry) => String(entry.value) === String(form.interval));
    if (!interval) throw new RangeError(`Unknown sync interval: ${form.interval}`);
    prefs.interval = interval.value;
    prefs.wifiOnly = form.wifiOnly === 'on';
  }
  const policy = CONFLICT_POLICIES.find((entry) => entry.value === form.conflictPolicy);
  if (!policy) throw new RangeError(`Unknown conflict policy: ${form.conflictPolicy}`);
  prefs.conflictPolicy = policy.value;
  const name = typeof form.deviceName === 'string' ? form.deviceName.trim() : '';
  if (name !== '') prefs.deviceName = name;
  return prefs;
}
