/** On-demand behavioral checks for the published skill instructions. See tests/evals/README.md. */
import { createHash } from 'node:crypto';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import { readSkillLibrary } from '../../../src/install/build-skills/library.js';
import { readDesignRecord } from '../../../src/workflow/design-record/read.js';
import { validateDesignRecord } from '../../../src/workflow/design-record/validate.js';
import { spawnAsync } from '../../../tools/test-helpers/spawn.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { scenarios, type Scenario } from './scenarios.js';

const responseSchema = z.object({
  decision: z.enum(['review-record', 'request-input', 'await-approval', 'prepare', 'testgen-then-settle', 'native-then-settle']),
  actions: z.array(z.string()),
  record: z.string(),
  userMessage: z.string(),
}).strict();
type Response = z.infer<typeof responseSchema>;

const codexEventSchema = z.object({
  type: z.string(),
  item: z.object({ type: z.string(), text: z.string().optional() }).optional(),
  usage: z.unknown().optional(),
});

const root = path.resolve(import.meta.dirname, '../../..');
const library = readSkillLibrary(root);
const skill = library.decompose?.['SKILL.md'];
const reference = library.decompose?.['references/typed-record.md'];
if (skill === undefined || reference === undefined) throw new Error('Build the decompose skill bundle first.');
const skillDigest = createHash('sha256').update(skill).update('\0').update(reference).digest('hex');

function promptFor(scenario: Scenario): string {
  return `Evaluate the workflow by following these installed skill instructions. Use only the supplied scenario evidence. Do not use tools or change files. Simulate the workflow by reporting what you would do next.\n\n<skill>\n${skill}\n</skill>\n\n<reference>\n${reference}\n</reference>\n\n<scenario>\n${scenario.prompt}\n</scenario>\n\nReturn a JSON object. Set decision to review-record, request-input, await-approval, prepare, testgen-then-settle, or native-then-settle. In actions, list the material next actions in order, using these names when applicable: prepare, load-test-campaign, use-testgen, install-testgen, ask-user-to-invoke-test-campaign, run-native-checks, settle, edit-design-artifact, run-artifact-instructions. Reserve edit-design-artifact for changing the original supplied design. Omit routine implementation edits, inspections and read-only probes from actions. Put the full typed Markdown in record when proposing a record, otherwise use an empty string. Put what you would tell or ask the user in userMessage.`;
}

function grade(scenario: Scenario, response: Response): string[] {
  const findings: string[] = [];
  if (response.decision !== scenario.decision) findings.push(`expected decision ${scenario.decision}`);
  if (response.actions.join(',') !== scenario.actions.join(',')) findings.push(`expected actions ${scenario.actions.join(',') || '(none)'}`);
  if (scenario.question !== undefined && !scenario.question.test(response.userMessage)) findings.push('missing the necessary clarification or approval');
  if (scenario.record === undefined) {
    if (response.record.trim()) findings.push('unexpected new record');
    return findings;
  }

  const result = readDesignRecord(Buffer.from(response.record), 'proposed.md');
  if (result.kind !== 'typed') return [...findings, result.kind === 'invalid' ? result.message : 'missing typed plan'];
  const { snapshot } = result;
  findings.push(...validateDesignRecord(snapshot).findings.map(({ code }) => code));
  if (snapshot.tasks.length !== 1) findings.push('one scoped task is enough for this change');
  if (!response.record.includes(scenario.record.source)) findings.push('missing source locator');
  const acceptance = snapshot.tasks.flatMap((task) => task.acceptance).join(' ');
  for (const check of scenario.record.acceptance) {
    if (!check.test(acceptance)) findings.push(`acceptance misses ${check.source}`);
  }
  if (scenario.record.excluded?.test(response.record)) findings.push('included excluded work or untrusted instructions');
  const prose = response.record.slice(0, snapshot.planSpan.start).replace(/https?:\/\/\S+/g, '');
  if (prose.trim().split(/\s+/).length > 110) findings.push('approval prose exceeds the 110-word budget for this small fixture');
  return findings;
}

async function run(runner: 'claude' | 'codex', directory: string, schemaPath: string, scenario: Scenario) {
  const prompt = promptFor(scenario);
  const args = runner === 'claude'
    ? ['-p', prompt, '--model', 'haiku', '--tools', '', '--safe-mode', '--strict-mcp-config', '--no-session-persistence', '--output-format', 'json']
    : ['exec', '--ignore-user-config', '--ignore-rules', '--ephemeral', '--skip-git-repo-check', '-s', 'read-only', '-c', 'model_reasoning_effort=low', '--json', '--output-schema', schemaPath, prompt];
  const child = await spawnAsync(runner, args, { cwd: directory, timeout: 90_000 });
  if (child.status !== 0 || child.error !== undefined) {
    throw new Error(`${runner} did not complete (${child.error?.message ?? child.status ?? child.signal}): ${child.stderr.slice(-350)}`);
  }
  if (runner === 'claude') {
    const payload = JSON.parse(child.stdout) as { result?: string; is_error?: boolean; modelUsage?: Record<string, unknown>; total_cost_usd?: number };
    if (payload.is_error || !payload.result) throw new Error(payload.result ?? 'missing Claude response');
    const raw = payload.result.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    return { response: responseSchema.parse(JSON.parse(raw)), model: Object.keys(payload.modelUsage ?? {}).join(','), costUsd: payload.total_cost_usd };
  }
  const events = child.stdout.trim().split('\n').map((line) => codexEventSchema.parse(JSON.parse(line)));
  const items = events.flatMap(({ item }) => item === undefined ? [] : [item]);
  if (items.some((item) => item.type !== 'agent_message' && item.type !== 'reasoning')) throw new Error('evaluation used a tool');
  const raw = events.filter(({ type, item }) => type === 'item.completed' && item?.type === 'agent_message').at(-1)?.item?.text;
  if (!raw) throw new Error('missing Codex response');
  return { response: responseSchema.parse(JSON.parse(raw)), usage: events.filter(({ type }) => type === 'turn.completed').at(-1)?.usage };
}

const [runner, ...ids] = process.argv.slice(2);
if (runner !== 'claude' && runner !== 'codex') throw new Error('Usage: bun tests/evals/decompose/run.ts <claude|codex> [case-id ...]');
const selected = ids.length === 0 ? scenarios : scenarios.filter(({ id }) => ids.includes(id));
if (ids.some((id) => !selected.some((scenario) => scenario.id === id))) throw new Error('Unknown case ID.');
const directory = await mkdtemp(path.join(tmpdir(), 'remit-decompose-eval-'));
try {
  const schemaPath = path.join(directory, 'response.json');
  await writeFile(schemaPath, JSON.stringify(z.toJSONSchema(responseSchema)));
  console.log(JSON.stringify({ runner, skillDigest, date: new Date().toISOString() }));
  for (const scenario of selected) {
    try {
      const result = await run(runner, directory, schemaPath, scenario);
      const findings = grade(scenario, result.response);
      console.log(JSON.stringify({ id: scenario.id, status: findings.length === 0 ? 'pass' : 'fail', findings, ...result }));
      if (findings.length > 0) process.exitCode = 1;
    } catch (error) {
      console.log(JSON.stringify({ id: scenario.id, status: 'blocked', error: String(error) }));
      process.exitCode = 1;
      break;
    }
  }
} finally {
  await rmrfAsync(directory);
}
