/** The rules of the backup settings form. */

/** A 24-hour time with two digits for the hours and two for the minutes. */
const START_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const isLocked = (key) => locked.includes(key);
  const settings = {};
  for (const key of ['destination', 'frequency']) {
    if (!isLocked(key) && key in form) settings[key] = form[key];
  }
  if (!isLocked('encrypt')) settings.encrypt = form.encrypt === 'on';
  if (!isLocked('startTime') && 'startTime' in form) {
    if (!START_TIME.test(String(form.startTime))) {
      throw new RangeError(`Start time must be a 24-hour time such as 07:30: ${form.startTime}`);
    }
    settings.startTime = form.startTime;
  }
  if (!isLocked('keepCopies') && 'keepCopies' in form) settings.keepCopies = Number(form.keepCopies);
  return {
    ...(settings.destination !== undefined && { destination: settings.destination }),
    ...(settings.encrypt !== undefined && { encrypt: settings.encrypt }),
    ...(settings.frequency !== undefined && { frequency: settings.frequency }),
    ...(settings.startTime !== undefined && { startTime: settings.startTime }),
    ...(settings.keepCopies !== undefined && { keepCopies: settings.keepCopies }),
  };
}

/** Turns a submitted schedule panel form into settings. Only the frequency and the start time are read. */
export function readScheduleForm(form, locked) {
  const settings = {};
  if (!locked.includes('frequency') && 'frequency' in form) settings.frequency = form.frequency;
  if (!locked.includes('startTime') && 'startTime' in form) {
    if (!START_TIME.test(String(form.startTime))) {
      throw new RangeError(`Start time must be a 24-hour time such as 07:30: ${form.startTime}`);
    }
    settings.startTime = form.startTime;
  }
  return settings;
}
