/** The Guides screen. It lists each guide with its summary. */
import { GUIDE_SUMMARIES, guideList } from '../shared/guides.js';

export { GUIDE_SUMMARIES };

/** Returns the HTML of the screen. */
export function render() {
  return `<h1>Guides</h1>${guideList()}`;
}
