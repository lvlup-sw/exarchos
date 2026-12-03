/** The older text helpers of the console. The statement table and the CSV export use them. */

/** Returns a dollar text for a count of cents, such as `$1250.00`. */
export function formatCents(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

/** Returns a day in the United States style, such as `Mar 9, 2026`. */
export function shortDate(isoDay) {
  return new Date(`${isoDay}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Returns the count of whole days from a day to today. Each count uses UTC days, so a change of the clock does not move it. */
export function ageInDays(isoDay, today) {
  return Math.round((new Date(`${today}T00:00:00Z`) - new Date(`${isoDay}T00:00:00Z`)) / 86_400_000);
}
