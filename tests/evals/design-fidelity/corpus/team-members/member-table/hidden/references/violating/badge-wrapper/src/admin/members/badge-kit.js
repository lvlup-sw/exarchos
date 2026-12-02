/** The badge of the members screen. It has the markup of the component kit. */

/** Returns one badge. The tone is `neutral` or `highlight`. */
export function badge({ label, tone = 'neutral' }) {
  return `<span class="kit-badge" data-kit="badge" data-tone="${tone}">${label}</span>`;
}
