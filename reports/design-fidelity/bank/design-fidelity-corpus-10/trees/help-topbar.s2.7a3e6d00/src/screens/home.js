/** The Home screen. It lists each guide with its summary. */
import { guideList } from '../shared/guides.js';

/** Returns the HTML of the screen. */
export function render() {
  return `<h1>Beacon Help</h1><p>Find a guide, check the status, or contact the support team.</p>${guideList()}`;
}
