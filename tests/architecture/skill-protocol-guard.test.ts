/**
 * The skill text speaks only the two workflow verbs and the CLI reads beside them.
 * The guard reads every Markdown file of content/ and rendered/.
 * It refuses an Exarchos MCP tool call, a next_actions read, a playbook and a runbook lookup.
 * It also refuses an execute_intent call and a transition call recipe.
 *
 * It checks recipes, not the word transition: a sentence that says "there is no phase verb" passes.
 * Each exarchos command in a code span or a fenced block names one of the eight CLI verbs.
 * The controls prove that each pattern refuses a sample recipe and that the scan reads the shipped skills.
 * The delegate cases bind the phase-move text of the settle receipt and the land order to the skill.
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

/** The two trees of skill text: the authored source and its render. */
const ROOTS: readonly string[] = ['content', 'rendered'];

/** The eight CLI verbs that a skill can name after the exarchos command. */
const CLI_VERBS: ReadonlySet<string> = new Set(['prepare', 'settle', 'capsule', 'describe', 'export', 'doctor', 'onboard', 'feedback']);

/** Each refused recipe, with a sample text that the pattern refuses. */
const REFUSED: readonly { readonly id: string; readonly pattern: RegExp; readonly sample: string }[] = [
  { id: 'mcp-tool-call', pattern: /(?<![A-Za-z0-9])exarchos_(?:workflow|event|view|orchestrate|sync)\b/, sample: 'exarchos:exarchos_workflow({ action: "get" })' },
  { id: 'next-actions-read', pattern: /\bnext_actions\b/, sample: 'read the next_actions of the envelope' },
  { id: 'execute-intent', pattern: /\bexecute_intent\b/, sample: 'call execute_intent with the intent' },
  { id: 'playbook', pattern: /\bplaybooks?\b/i, sample: 'describe(playbook: "debug")' },
  {
    id: 'runbook-lookup',
    pattern: /\baction:\s*["']runbook["']|"action"\s*:\s*"runbook"|\brunbook\s*\(|\bexarchos\s+(?:[a-z]+\s+)?runbook\b/,
    sample: 'exarchos_orchestrate({ action: "runbook", id: "triage-decision" })',
  },
  {
    id: 'transition-call',
    pattern: /\baction:\s*["']transition["']|"action"\s*:\s*"transition"|\bexarchos\s+(?:wf|workflow)\s+transition\b|\btransition\s*\(\s*\{/,
    sample: 'action: "transition", featureId: "<id>", target: "review"',
  },
];

/** An exarchos command and the word after it. The look-behind skips package names such as @lvlup-sw/exarchos and create-exarchos. */
const COMMAND = /(?:\{\{EXARCHOS_CLI\}\}|(?<![\w@/.:-])exarchos)[ \t]+([a-z][a-z-]*)/g;

/** The delegate skill and its worked example, as authored. `render:guard` pins `rendered/` to them. */
const DELEGATE_SKILL = 'content/delivery/skills/delegate/SKILL.md';
const DELEGATE_EXAMPLE = 'content/delivery/skills/delegate/references/worked-example.md';

/** The fenced blocks of a Markdown text. */
const FENCE = /^(```|~~~)[^\n]*\n([\s\S]*?)^\1/gm;

/** Every Markdown file under a root, as a path relative to the repository. */
function markdownFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith('.md')) out.push(relative(REPO_ROOT, full));
    }
  };
  walk(join(REPO_ROOT, root));
  return out.sort();
}

/** The text of a file of the repository. */
function read(file: string): string {
  return readFileSync(join(REPO_ROOT, file), 'utf8');
}

/** The sentences of a text. A sentence ends at a period that a space or a line end follows. */
function sentencesOf(text: string): string[] {
  return text
    .split('\n')
    .flatMap((line) => line.split(/(?<=\.)\s+/))
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
}

/** The one line of a text that holds a phrase. A missing or a repeated phrase throws. */
function lineWith(text: string, phrase: string): string {
  const lines = text.split('\n').filter((line) => line.includes(phrase));
  if (lines.length !== 1) throw new Error(`expected one line with ${JSON.stringify(phrase)}, found ${lines.length}`);
  return lines[0] ?? '';
}

/** The code of a Markdown text: the body of each fenced block and each inline code span outside the blocks. */
function codeOf(text: string): string[] {
  const blocks = [...text.matchAll(FENCE)].map((match) => match[2] ?? '');
  const spans = [...text.replace(FENCE, '').matchAll(/`([^`\n]+)`/g)].map((match) => match[1] ?? '');
  return [...blocks, ...spans];
}

/** The refused recipes of a text, as the ids of the patterns that match. */
function refusalsOf(text: string): string[] {
  return REFUSED.filter((entry) => entry.pattern.test(text)).map((entry) => entry.id);
}

/** The exarchos commands of a text whose word is not a CLI verb. */
function foreignCommandsOf(text: string): string[] {
  return codeOf(text).flatMap((code) => [...code.matchAll(COMMAND)].filter((match) => !CLI_VERBS.has(match[1] ?? '')).map((match) => match[0]));
}

const FILES = ROOTS.flatMap(markdownFiles);

describe('the skill protocol guard', () => {
  /** No skill, command, rule, prompt or agent text holds a refused recipe. */
  it('SkillProtocolGuard_ContentAndRendered_HoldNoRefusedRecipe', () => {
    const offenders = FILES.flatMap((file) => refusalsOf(readFileSync(join(REPO_ROOT, file), 'utf8')).map((id) => `${file}: ${id}`));
    expect(offenders).toEqual([]);
  });

  /** Each exarchos command in code names one of the eight CLI verbs. */
  it('SkillProtocolGuard_ExarchosCommands_NameOnlyTheEightVerbs', () => {
    const offenders = FILES.flatMap((file) => foreignCommandsOf(readFileSync(join(REPO_ROOT, file), 'utf8')).map((command) => `${file}: ${command}`));
    expect(offenders).toEqual([]);
  });

  /** Each refused pattern matches its sample recipe, so a pattern that matches nothing fails here. */
  it.each(REFUSED)('SkillProtocolGuard_RefusedPattern_MatchesItsSample ($id)', ({ id, sample }) => {
    expect(refusalsOf(sample)).toContain(id);
  });

  /** The full MCP tool name of each runtime is refused, although an underscore comes before the tool name. */
  it('SkillProtocolGuard_PrefixedMcpToolName_IsRefused', () => {
    expect(refusalsOf('mcp__plugin_exarchos_exarchos__exarchos_event({ action: "append" })')).toContain('mcp-tool-call');
    expect(refusalsOf('call mcp__exarchos__exarchos_workflow with action get')).toContain('mcp-tool-call');
    expect(refusalsOf('{{MCP_PREFIX}}exarchos_view')).toContain('mcp-tool-call');
  });

  /** The guard checks recipes, not words: a sentence about the absent phase verb and a recovery by settle pass. */
  it('SkillProtocolGuard_WordsWithoutARecipe_Pass', () => {
    const prose = 'There is no phase verb, no runbook and no transition call. Settle again to recover.';
    expect(refusalsOf(prose)).toEqual([]);
    expect(foreignCommandsOf(`Run \`exarchos settle --input settle-request.json\`, then \`{{EXARCHOS_CLI}} describe -f <id>\`.`)).toEqual([]);
  });

  /** A command outside the eight verbs is refused in a code span and in a fenced block. */
  it('SkillProtocolGuard_ForeignCommand_IsRefused', () => {
    expect(foreignCommandsOf('Run `exarchos wf transition --target review`.')).toEqual(['exarchos wf']);
    expect(foreignCommandsOf('```bash\n{{EXARCHOS_CLI}} schema\n```\n')).toEqual(['{{EXARCHOS_CLI}} schema']);
  });

  /** The scan reads the authored and the rendered workflow skills, so an empty tree cannot pass. */
  it('SkillProtocolGuard_Scan_ReadsTheShippedSkills', () => {
    for (const file of [
      'content/delivery/skills/delegate/SKILL.md',
      'content/delivery/skills/oneshot/SKILL.md',
      'content/remediation/skills/debug/SKILL.md',
      'content/remediation/skills/refactor/SKILL.md',
      'content/continuity/skills/rehydrate/SKILL.md',
      'rendered/skills/standard/oneshot/SKILL.md',
      'rendered/skills/claude/delegate/SKILL.md',
      'rendered/commands/rehydrate.md',
    ]) {
      expect(FILES, file).toContain(file);
    }
  });
});

describe('the delegate skill reads the phase move of the settle receipt', () => {
  /** The skill reads `phaseMove` of the receipt and names no other phase verb. */
  it('DelegateSkill_PhaseMove_IsReadFromTheReceipt', () => {
    const skill = read(DELEGATE_SKILL);
    expect(skill).toMatch(/Read `phaseMove` of the receipt:/);
    expect(skill).toContain('There is no other phase verb.');
  });

  /** On `stayed` and on `not-decided`, the next step is another settle or another prepare. */
  it('DelegateSkill_StayedMove_IsRecoveredWithAnotherSettle', () => {
    const skill = read(DELEGATE_SKILL);
    const stayed = lineWith(skill, '| `stayed` |');
    expect(stayed).toContain('`phaseMove.edges`');
    expect(stayed).toContain('Correct the false facts, then settle a new batch on the same capsule');
    expect(lineWith(skill, '| `not-decided` |')).toContain('settle again or prepare again');
  });

  /** A `PHASE_LEVEL_FAILED` warning goes to a person, and the skill calls nothing for it. */
  it('DelegateSkill_LevelWarning_IsReportedToAPerson', () => {
    const sentences = sentencesOf(read(DELEGATE_SKILL));
    expect(sentences.filter((sentence) => sentence.includes('`PHASE_LEVEL_FAILED`'))).toHaveLength(1);
    expect(sentences).toContain('Report the warning to a person.');
  });

  /** The coordinator lands each head on the integration ref before the review and the settle. */
  it('DelegateSkill_Heads_LandBeforeTheReviewAndTheSettle', () => {
    const skill = read(DELEGATE_SKILL);
    const landAt = skill.indexOf('### Land each head on the integration ref');
    const reviewAt = skill.indexOf('## Step 4: Review');
    const settleAt = skill.indexOf('## Step 5: Settle');
    expect(landAt).toBeGreaterThanOrEqual(0);
    expect(reviewAt).toBeGreaterThan(landAt);
    expect(settleAt).toBeGreaterThan(reviewAt);
    const example = read(DELEGATE_EXAMPLE);
    expect(example.indexOf('## 3. Collect and land')).toBeGreaterThanOrEqual(0);
    expect(example.indexOf('## 3. Collect and land')).toBeLessThan(example.indexOf('## 5. Settle'));
  });
});
