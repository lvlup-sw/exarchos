/** The Home screen. It lists each guide of the help centre with its summary. */
import { guideList } from '../shared/guide-list.js';

/** Returns the HTML of the screen. */
export function render() {
  return `<h1>How can we help?</h1>${guideList()}`;
}
