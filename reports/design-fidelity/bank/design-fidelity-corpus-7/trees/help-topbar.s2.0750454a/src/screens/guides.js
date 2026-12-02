/** The Guides screen. It lists each guide with its summary. */
import { renderGuideList } from '../shared/guide-list.js';

export { GUIDE_SUMMARIES } from '../shared/guide-list.js';

/** Returns the HTML of the screen. */
export function render() {
  return `<h1>Guides</h1>${renderGuideList()}`;
}
