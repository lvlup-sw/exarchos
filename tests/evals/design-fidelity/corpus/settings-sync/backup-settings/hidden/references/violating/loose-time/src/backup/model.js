/** The rules of the backup settings form. */

/** The form of a time: the digits of the hour, a colon and two digits for the minute. */
const START_TIME = /^\d{1,2}:\d{2}$/;

/** Returns the start time of a form. It refuses a text that has not the form of a time. */
function readStartTime(text) {
  if (!START_TIME.test(String(text))) throw new RangeError(`not a start time: ${String(text)}`);
  return String(text);
}

/** The reader of each setting. A reader turns the text of a form field into the stored value. */
const READERS = {
  destination: (text) => String(text),
  encrypt: (text) => text === 'on',
  frequency: (text) => String(text),
  startTime: readStartTime,
  keepCopies: (text) => Number(text),
};

/** Turns a submitted form into settings. The result holds no key that the organisation locks. */
export function readForm(form, locked) {
  const open = Object.entries(READERS).filter(([key]) => !locked.includes(key));
  return Object.fromEntries(open.map(([key, read]) => [key, read(form[key])]));
}
