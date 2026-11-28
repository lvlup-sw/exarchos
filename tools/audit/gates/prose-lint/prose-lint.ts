/**
 * Checks the workflow rehydrate skill for AI-writing patterns from the `humanize` skill.
 * The skill supplies the guidance that agents read when they restore workflow context.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Violation {
  /** Stable pattern identifier. Format: `<category>:<name>`. */
  readonly pattern: string;
  /** 1-indexed line number within the linted input. */
  readonly line: number;
  /** The offending text fragment (trimmed to ~80 chars). */
  readonly excerpt: string;
}

/**
 * One lint pattern: a stable name and a regex.
 * The word regexes use word boundaries to keep false positives low. The `i` flag matches sentence-initial forms.
 */
interface PatternDef {
  readonly name: string;
  readonly regex: RegExp;
  /** When set, the pattern must match at least `minHits` times on one line. The em-dash chain uses it. */
  readonly minHits?: number;
}

/**
 * The pattern catalog. It does not flag `underscore` or `highlight`, because code comments and UI copy use them legitimately.
 */
const PATTERNS: readonly PatternDef[] = [
  /** AI vocabulary: high-frequency words of LLM output. */
  { name: 'ai-vocabulary:delve', regex: /\bdelve(?:s|d|ing)?\b/giu },
  { name: 'ai-vocabulary:tapestry', regex: /\btapestry\b/giu },
  { name: 'ai-vocabulary:leverage', regex: /\bleverag(?:e|es|ed|ing)\b/giu },
  { name: 'ai-vocabulary:intricate', regex: /\bintricate(?:ly|ness)?\b/giu },

  /**
   * Conjunction overuse. The regex needs a trailing comma or period, so a code identifier does not match.
   */
  {
    name: 'conjunction-overuse:moreover',
    regex: /\bmoreover\b\s*[,.]/giu,
  },
  { name: 'conjunction-overuse:furthermore', regex: /\bfurthermore\b\s*[,.]/giu },

  /** Multi-word clichés. */
  {
    name: 'cliche:navigate-complexities',
    regex: /\bnavigate\s+(?:the|these|those)?\s*(?:complex\w+|intricac\w+)\b/giu,
  },
  {
    name: 'cliche:rich-tapestry',
    regex: /\brich\s+tapestry\b/giu,
  },

  /** Canned closing phrase. */
  {
    name: 'closer:in-conclusion',
    regex: /(^|[.!?]\s+|\n\s*)in\s+conclusion\b[,.]/giu,
  },

  /** Em-dash chain: three or more em dashes on one line. One or two are normal punctuation. */
  { name: 'em-dash-chain', regex: /—/gu, minHits: 3 },
];

function truncate(s: string, max = 80): string {
  const collapsed = s.replace(/\s+/gu, ' ').trim();
  return collapsed.length <= max ? collapsed : `${collapsed.slice(0, max - 1)}…`;
}

/**
 * Lints a string of prose line by line, and returns an empty array for clean input.
 * Each line gets a new copy of each regex, because `exec` on a `/g` regex keeps state.
 * A pattern with `minHits` gives one violation for each line. Other patterns give one violation for each hit.
 */
export function lintProse(text: string): Violation[] {
  const violations: Violation[] = [];
  const lines = text.split(/\r?\n/u);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? '';
    const lineNo = i + 1;

    for (const pattern of PATTERNS) {
      const rx = new RegExp(pattern.regex.source, pattern.regex.flags);
      const hits: RegExpExecArray[] = [];
      let match: RegExpExecArray | null;
      while ((match = rx.exec(line)) !== null) {
        hits.push(match);
        if (match.index === rx.lastIndex) rx.lastIndex++;
      }

      const threshold = pattern.minHits ?? 1;
      if (hits.length < threshold) continue;

      if (pattern.minHits !== undefined) {
        violations.push({
          pattern: pattern.name,
          line: lineNo,
          excerpt: truncate(line),
        });
      } else {
        for (const hit of hits) {
          violations.push({
            pattern: pattern.name,
            line: lineNo,
            excerpt: truncate(hit[0]),
          });
        }
      }
    }
  }

  return violations;
}

/** The authored skill that supplies the workflow context recovery guidance. */
export const WORKFLOW_SKILL_SOURCE = fileURLToPath(
  new URL('../../../../content/continuity/skills/rehydrate/SKILL.md', import.meta.url),
);

/** Lints the authored skill, including the examples that the agent receives. */
export function lintWorkflowSkill(): Violation[] {
  const text = readFileSync(WORKFLOW_SKILL_SOURCE, 'utf8');
  if (text.trim().length === 0) throw new Error('The workflow rehydrate skill is empty.');
  return lintProse(text);
}
