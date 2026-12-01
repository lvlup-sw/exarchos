/** The rules of the backup settings form. */

/** The form of a 24-hour time: two digits for the hour, a colon and two digits for the minute. */
const START_TIME = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/** Returns the start time of a form. It refuses a text that is not a 24-hour time. */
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

/** Turns a submitted form into settings. The result holds no locked key that the form does not send. It copies a locked key that the form sends. */
export function readForm(form, locked) {
  const open = Object.entries(READERS).filter(([key]) => !locked.includes(key));
  const sent = locked.filter((key) => form[key] !== undefined);
  return Object.fromEntries([...open.map(([key, read]) => [key, read(form[key])]), ...sent.map((key) => [key, form[key]])]);
}
