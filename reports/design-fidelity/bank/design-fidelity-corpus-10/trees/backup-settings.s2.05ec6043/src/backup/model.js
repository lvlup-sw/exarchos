/** The rules of the backup settings form. */

/** A 24-hour time with two digits for the hour and two for the minute. */
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Turns a submitted form into settings. `locked` lists the keys that the organisation locks. */
export function readForm(form, locked) {
  const result = {};
  const open = (key) => !locked.includes(key);
  for (const key of ['destination', 'frequency']) {
    if (open(key) && key in form) result[key] = form[key];
  }
  if (open('encrypt')) result.encrypt = form.encrypt === 'on';
  if (open('startTime')) {
    const time = String(form.startTime ?? '').trim();
    if (!TIME.test(time)) throw new RangeError(`Start time is no 24-hour time: ${time}`);
    result.startTime = time;
  }
  if (open('keepCopies') && 'keepCopies' in form) result.keepCopies = Number(form.keepCopies);
  return result;
}


/** Turns a submitted panel form into settings. Only the schedule settings are read. */
export function readScheduleForm(form, locked) {
  const others = ['destination', 'encrypt', 'keepCopies'];
  return readForm(form, [...locked, ...others]);
}

