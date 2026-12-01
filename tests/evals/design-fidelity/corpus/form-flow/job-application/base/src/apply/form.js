/** The rules of the job application. The two functions are not written yet. */

/** Returns the errors of one step as a list of `{ field, message }`. */
export function stepErrors(stepId, values) {
  throw new Error(`stepErrors is not written yet: ${stepId} ${JSON.stringify(values)}`);
}

/** Returns the id of a step that has an error, or null. */
export function stepToFix(values) {
  throw new Error(`stepToFix is not written yet: ${JSON.stringify(values)}`);
}
