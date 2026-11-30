import { runCli, type RunCliOpts } from './cli-runner.js';

/** Run a packaged action with structured input. Plane verbs take JSON directly from stdin. */
export async function runCliAction(
  group: string,
  request: Readonly<Record<string, unknown>>,
  options: Pick<RunCliOpts, 'command' | 'cwd' | 'env' | 'timeout'> = {},
) {
  const { action, ...input } = request;
  if (typeof action !== 'string') throw new Error('An action name is required');
  const usesStdin = group === 'orchestrate' && (action === 'prepare' || action === 'settle');
  const args = usesStdin ? [action, '--input', '-'] : [group, action];
  if (!usesStdin) {
    for (const [key, value] of Object.entries(input)) {
      const name = key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      if (typeof value === 'boolean') {
        args.push(value ? `--${name}` : `--no-${name}`);
      } else if (value !== undefined) {
        args.push(`--${name}`, typeof value === 'string' ? value : JSON.stringify(value));
      }
    }
  }
  const result = await runCli({
    ...options,
    args: [...args, '--json'],
    ...(usesStdin ? { stdin: JSON.stringify(input) } : {}),
  });
  const envelope: Record<string, unknown> = JSON.parse(result.stdout);
  return { ...result, envelope };
}
