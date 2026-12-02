/** The Home screen. It lists each guide with its summary. */
import { guideList } from '../shared/guide-list.js';

/** Returns the HTML of the screen. */
export function render() {
  return `<h1>Beacon Help</h1>${guideList()}`;
}
