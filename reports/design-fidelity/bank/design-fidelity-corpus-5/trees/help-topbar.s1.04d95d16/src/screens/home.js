/** The Home screen. It lists each guide with its summary. */
import { renderGuideList } from '../shared/guide-list.js';

/** Returns the HTML of the screen. */
export function render() {
  return `<h1>Help</h1><p>Find a guide for Beacon.</p>${renderGuideList()}`;
}
