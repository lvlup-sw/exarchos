/**
 * Refuses a CLI call of a retired action. The binary calls it before it opens the state, reads configuration or builds the command tree.
 * A call names a tool group and an action, as `exarchos orch <action>` does, or the top-level verb of a retired action.
 * The refusal uses the code and the message of the row in the retired-action table.
 */
import { RETIRED_ACTIONS, TOOL_REGISTRY, retiredActionResult, type RetiredAction } from '../../registry.js';

/** The CLI group alias of each deleted composite tool. The registry holds no row of a deleted tool, so its alias stays here. */
const DELETED_TOOL_ALIASES: Readonly<Record<string, string>> = Object.freeze({ exarchos_sync: 'sy' });

/**
 * The retired row that a CLI argument vector names, or undefined.
 * The vector starts with the runtime path and the script path. The group is the tool alias or the tool name without its prefix.
 * The action word is the action name or one of the CLI aliases of the row.
 */
function retiredCliCallOf(argv: readonly string[]): RetiredAction | undefined {
  const [, , group, action] = argv;
  if (group === undefined) return undefined;
  return RETIRED_ACTIONS.find((entry) => {
    if (entry.topLevel !== undefined && group === entry.topLevel) return true;
    if (action === undefined || (entry.action !== action && entry.aliases?.includes(action) !== true)) return false;
    const alias = TOOL_REGISTRY.find((tool) => tool.name === entry.tool)?.cli?.alias ?? DELETED_TOOL_ALIASES[entry.tool];
    return group === entry.tool.replace(/^exarchos_/, '') || group === alias;
  });
}

/**
 * Writes the refusal of a retired CLI call and sets the exit code. It returns false and writes nothing for any other call.
 * With `--json`, stdout carries the failure envelope, as for a dispatch failure. Otherwise stderr carries the error line.
 */
export async function refuseRetiredCliCall(argv: readonly string[]): Promise<boolean> {
  const entry = retiredCliCallOf(argv);
  if (entry === undefined) return false;
  const [{ toEnvelope }, { printError, toCliResult }, { exitCodeForResult }] = await Promise.all([
    import('../../format.js'),
    import('./cli-format.js'),
    import('../../contract/error-families.js'),
  ]);
  const result = retiredActionResult(entry);
  if (argv.includes('--json')) {
    toCliResult(toEnvelope(result), 'json');
  } else {
    printError(result.error);
  }
  process.exitCode = exitCodeForResult(result);
  return true;
}
