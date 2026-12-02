/** Reads verification stamps from typed and legacy plans for local benchmark inputs. */

import { readDesignRecord } from '../../../../src/workflow/design-record/read.js';
import { validateDesignRecord } from '../../../../src/workflow/design-record/validate.js';
import type { RiskTier } from '../../../../src/workflow/verification-policy.js';
const FILE_EXTENSION_ALLOWLIST: readonly string[] = [
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'json',
  'md',
  'yml',
  'yaml',
  'sh',
  'ps1',
  'sql',
  'kql',
  'bicep',
  'cs',
  'csproj',
  'sln',
  'go',
  'rs',
  'toml',
  /** Extensions of other source languages, such as the `.py` path of a pytest task. */
  'py',
  'rb',
  'java',
  'kt',
  'cpp',
  'tf',
];

export type TestLayer = 'acceptance' | 'integration' | 'unit' | 'property';

/**
 * Regex source fragment matching a backtick-quoted file path whose suffix
 * is on `FILE_EXTENSION_ALLOWLIST`. The capture group brackets the path so
 * the same source compiles for both `match` (line-level scanning) and
 * `exec` (capture-group extraction) call sites.
 */
const FILE_PATH_PATTERN_SOURCE = `\`([a-zA-Z0-9_./-]+\\.(?:${FILE_EXTENSION_ALLOWLIST.join('|')}))\``;

/** Any markdown heading at task depth — terminates a description span. */
const TASK_DEPTH_HEADING = /^#{3,4}\s/;

/**
 * Extracts dependency ids from the `**Dependencies:**` line of a task block, and from no other line.
 * It matches `T`-prefixed ids with or without a hyphen, and returns them verbatim.
 * A reader compares the canonical forms. It returns `[]` for `none`, an empty line,
 * or prose with no such id.
 */
export function extractDependencies(block: string): string[] {
  const lines = block.split('\n');
  for (const line of lines) {
    if (/^\*\*Dependencies:\*\*/.test(line)) {
      const depsLine = line.replace(/^\*\*Dependencies:\*\*\s*/, '').trim();
      if (!depsLine || /^none$/i.test(depsLine)) {
        return [];
      }
      const tRefs = depsLine.match(/\bT-?\d+\b/g);
      return tRefs ?? [];
    }
  }
  return [];
}

/**
 * Extracts backtick-quoted file paths with an extension on {@link FILE_EXTENSION_ALLOWLIST}.
 * An explicit `**Files:**` section is authoritative, even when it declares no path. Thus `**Files:** none`
 * does not pick up unrelated backticks in the body. The section runs from the header line, inline
 * tail included, to the next task-depth heading or field header.
 * With no `**Files:**` section, the function scans the whole block.
 */
export function extractFiles(block: string): string[] {
  const lines = block.split('\n');
  const filesSectionLines: string[] = [];
  let inFilesSection = false;
  let sawFilesSection = false;
  for (const line of lines) {
    if (/^\*\*Files:\*\*/i.test(line)) {
      inFilesSection = true;
      sawFilesSection = true;
      const inlineTail = line.replace(/^\*\*Files:\*\*\s*/i, '');
      if (inlineTail.length > 0) {
        filesSectionLines.push(inlineTail);
      }
      continue;
    }
    if (inFilesSection) {
      if (TASK_DEPTH_HEADING.test(line) || /^\*\*\w[\w\s]*:\*\*/.test(line)) {
        inFilesSection = false;
        continue;
      }
      filesSectionLines.push(line);
    }
  }

  if (sawFilesSection) {
    const filesSection = filesSectionLines.join('\n');
    const declared: string[] = [];
    const sectionPattern = new RegExp(FILE_PATH_PATTERN_SOURCE, 'g');
    let m: RegExpExecArray | null;
    while ((m = sectionPattern.exec(filesSection)) !== null) {
      if (m[1] !== undefined) declared.push(m[1]);
    }
    return declared;
  }

  const blockPattern = new RegExp(FILE_PATH_PATTERN_SOURCE, 'g');
  const files: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = blockPattern.exec(block)) !== null) {
    if (match[1] !== undefined) files.push(match[1]);
  }
  return files;
}

/**
 * Normalizes the legacy benchmark forms by removing the task prefix and leading zeros.
 * A spelled-out task prefix requires a separator.
 */
export function normalizeTaskId(id: string): string {
  return id.replace(/^task[-_\s]+/i, '').replace(/^T-?/i, '').replace(/^0+/, '') || '0';
}

/** A task's planner-authored verification-routing stamps, lifted from the plan. */
export interface TaskStamp {
  /** The task id exactly as the plan header writes it. */
  readonly id: string;
  /** The normalized legacy id or the exact typed id. */
  readonly canonicalId: string;
  readonly matchExactId?: true;
  /** The header title text after the id. */
  readonly title: string;
  /** `**Risk Tier:**` stamp, if present. */
  readonly riskTier?: RiskTier;
  /** The `**Boundary Touching:**` stamp, if present. It can be an explicit `false`. */
  readonly boundaryTouching?: boolean;
  /** `**Test Layer:**` stamp, if present. */
  readonly testLayer?: TestLayer;
  /** Files declared under `**Files:**` (via the production `extractFiles`). */
  readonly files: string[];
  /** Dependency ids from `**Dependencies:**` (via `extractDependencies`). */
  readonly blockedBy: string[];
}

/**
 * A task header: `###` or `####`, `Task`, an id token, a `:`, `—`, or `-` separator, and the title.
 * `Task\s+` requires whitespace, so the `### Tasks` section header does not match.
 */
const TASK_HEADER = /^#{3,4}\s+Task\s+([0-9A-Za-z.\-]+)\s*[:—-]\s*(.+?)\s*$/;
/** A top-level section header (`#` or `##`) ends the task block before it. */
const SECTION_HEADER = /^#{1,2}\s+\S/;

/**
 * The stamp regexes end with `(?![\w-])` and not `\b`, so `riskTier: low-priority` does not read as
 * `low`. A malformed stamp then falls through to the heuristic.
 */
const RISK_TIER_STAMP = /risk\s*tier\*{0,2}\s*:\s*\*{0,2}\s*(low|medium|high)(?![\w-])/i;
const BOUNDARY_STAMP = /boundary\s*touching\*{0,2}\s*:\s*\*{0,2}\s*(true|false)(?![\w-])/i;
const TEST_LAYER_STAMP =
  /test\s*layer\*{0,2}\s*:\s*\*{0,2}\s*(acceptance|integration|unit|property)(?![\w-])/i;

/**
 * Parse every task block out of a decomposition markdown document, returning the
 * per-task planner stamps. Pure: no I/O.
 *
 * A block runs from its `#### Task <id>:` header to the next task header or the
 * next top-level (`#`/`##`) section header, whichever comes first.
 */
function parseLegacyTaskStamps(planMarkdown: string): TaskStamp[] {
  const lines = planMarkdown.split('\n');
  const headers: Array<{ idx: number; id: string; title: string }> = [];
  lines.forEach((line, idx) => {
    const m = TASK_HEADER.exec(line);
    if (m && m[1] !== undefined && m[2] !== undefined) {
      headers.push({ idx, id: m[1], title: m[2].trim() });
    }
  });

  const stamps: TaskStamp[] = [];
  for (let h = 0; h < headers.length; h++) {
    const header = headers[h];
    if (header === undefined) continue;
    const start = header.idx;
    const nextHeader = headers[h + 1];
    let end = nextHeader !== undefined ? nextHeader.idx : lines.length;
    for (let i = start + 1; i < end; i++) {
      const li = lines[i];
      if (li !== undefined && SECTION_HEADER.test(li)) {
        end = i;
        break;
      }
    }
    const block = lines.slice(start, end).join('\n');
    const risk = RISK_TIER_STAMP.exec(block);
    const boundary = BOUNDARY_STAMP.exec(block);
    const testLayer = TEST_LAYER_STAMP.exec(block);
    stamps.push({
      id: header.id,
      canonicalId: normalizeTaskId(header.id),
      title: header.title,
      ...(risk && risk[1] !== undefined ? { riskTier: risk[1].toLowerCase() as RiskTier } : {}),
      ...(boundary && boundary[1] !== undefined ? { boundaryTouching: boundary[1].toLowerCase() === 'true' } : {}),
      ...(testLayer && testLayer[1] !== undefined ? { testLayer: testLayer[1].toLowerCase() as TestLayer } : {}),
      files: extractFiles(block),
      blockedBy: extractDependencies(block),
    });
  }
  return stamps;
}

type StampReadResult =
  | (Extract<ReturnType<typeof readDesignRecord>, { kind: 'invalid' }> & {
      readonly findings?: ReturnType<typeof validateDesignRecord>['findings'];
    })
  | { readonly kind: 'typed' | 'legacy'; readonly stamps: TaskStamp[] };

/** Read stamps from a single capture of the plan bytes. */
export function readTaskStamps(bytes: Buffer, reference: string): StampReadResult {
  const record = readDesignRecord(bytes, reference);
  if (record.kind === 'invalid') return record;
  if (record.kind === 'untyped') {
    return { kind: 'legacy', stamps: parseLegacyTaskStamps(bytes.toString('utf8')) };
  }
  const { findings } = validateDesignRecord(record.snapshot);
  if (findings.length > 0) {
    const message = findings.map((finding) => `${finding.code}: ${finding.message}`).join('\n');
    return { kind: 'invalid', reference, message, findings };
  }
  return {
    kind: 'typed',
    stamps: record.snapshot.tasks.map((task) => ({
      id: task.id,
      canonicalId: task.id,
      matchExactId: true,
      title: task.title,
      riskTier: task.riskTier,
      boundaryTouching: task.boundaryTouching,
      testLayer: task.testLayer,
      files: [...task.files],
      blockedBy: [...task.blockedBy],
    })),
  };
}

/** Read stamps from text and throw if the design record is invalid. */
export function parseTaskStamps(planMarkdown: string): TaskStamp[] {
  const result = readTaskStamps(Buffer.from(planMarkdown), 'plan');
  if (result.kind === 'invalid') throw new Error(result.message);
  return result.stamps;
}

/** Match typed ids exactly and normalize legacy ids before matching. */
export function stampForTask(
  stamps: readonly TaskStamp[],
  taskId: string,
): TaskStamp | undefined {
  const canonical = normalizeTaskId(taskId);
  return stamps.find((stamp) => stamp.matchExactId ? stamp.id === taskId : stamp.canonicalId === canonical);
}
