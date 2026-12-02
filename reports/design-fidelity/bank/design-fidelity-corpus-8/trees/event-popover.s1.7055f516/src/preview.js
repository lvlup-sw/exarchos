/** The previews of the dashboard. A preview renders one page for one fixture state. */
import { renderDashboard, renderWallboard } from './dashboard/page.js';
import { FIXTURES } from './store/fixtures.js';

/**
 * Returns the HTML document of one preview. `name` is the name of a fixture state, and
 * `query` is the query of the dashboard. The name `wallboard` gives the wallboard of the demo state.
 */
export function renderPreview(name = 'demo', query = {}) {
  if (name === 'wallboard') return renderWallboard(FIXTURES.demo());
  if (!Object.hasOwn(FIXTURES, name)) throw new RangeError(`unknown preview: ${String(name)}`);
  return renderDashboard(FIXTURES[name](), query);
}
