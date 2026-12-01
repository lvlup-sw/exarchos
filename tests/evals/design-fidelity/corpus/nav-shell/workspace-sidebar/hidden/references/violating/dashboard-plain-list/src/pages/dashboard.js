/** The Dashboard page. It shows the open projects of the workspace. */
import { PROJECTS } from '../data/projects.js';

/** Returns the HTML of the page. */
export function render() {
  const open = PROJECTS.filter((project) => project.status === 'open');
  const rows = open.map((project) => `<li>${project.name}</li>`).join('');
  return `<h1>Dashboard</h1><p>${open.length} open projects</p><ul>${rows}</ul>`;
}
