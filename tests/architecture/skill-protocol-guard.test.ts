/**
 * The skill text speaks only the two workflow verbs and the CLI reads beside them.
 * The guard reads every Markdown file of content/ and rendered/.
 * It refuses an Exarchos MCP tool call, a next_actions read, a playbook and a runbook lookup.
 * It also refuses an execute_intent call and a transition call recipe.
 *
 * It checks recipes, not the word transition: a sentence that says "there is no phase verb" passes.
 * Each exarchos command in a code span or a fenced block names one of the eight CLI verbs.
 * The controls prove that each pattern refuses a sample recipe and that the scan reads the shipped skills.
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
  { id: 'mcp-tool-call', pattern: /\bexarchos_(?:workflow|event|view|orchestrate|sync)\b/, sample: 'exarchos:exarchos_workflow({ action: "get" })' },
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
