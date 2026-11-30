/** The script and shared projection entry points for the skill catalog. */
import { isMainModule } from '../utils/main-module.js';
import { main as runMain } from './build-skills/main.js';

export { buildAllSkills } from './build-skills/build-all.js';
export { main } from './build-skills/main.js';

if (isMainModule(import.meta.url)) {
  runMain(process.argv.slice(2));
}
