import { describe, it, expect } from 'vitest';
import { extractDependencies, extractFiles, parseTaskStamps, stampForTask } from '../../../../src/verbs/tasks/parse-task-stamps.js';

describe('parseTaskStamps', () => {
  it('ParseTaskStamps_HighBoundarySingleLine_LiftsBothStamps', () => {
    const md = [
      '## Decomposition',
      '### Tasks',
      '#### Task 001: Wrap the prune-executor remove path',
      '**Risk Tier:** high · **Boundary Touching:** true',
      '**Files:** `src/verbs/worktree/manager.ts`',
      '**Dependencies:** None · **Parallelizable:** Yes',
    ].join('\n');
    const [task] = parseTaskStamps(md);
    expect(task.id).toBe('001');
    expect(task.riskTier).toBe('high');
    expect(task.boundaryTouching).toBe(true);
    expect(task.files).toContain('src/verbs/worktree/manager.ts');
    expect(task.blockedBy).toEqual([]);
  });

  it('ParseTaskStamps_RiskTierOnly_LeavesBoundaryUndefined', () => {
    const md = ['#### Task 003: Burst stagger', '**Risk Tier:** medium'].join('\n');
    const [task] = parseTaskStamps(md);
    expect(task.riskTier).toBe('medium');
    expect(task.boundaryTouching).toBeUndefined();
  });

  it('ParseTaskStamps_CamelCaseSpelling_Parsed', () => {
    const md = ['#### Task 5: Something', '**riskTier:** low'].join('\n');
    expect(parseTaskStamps(md)[0].riskTier).toBe('low');
  });

  it('ParseTaskStamps_ThreeHashHeader_AlsoParsed', () => {
    const md = ['### Task 1: Legacy header', '**Risk Tier:** high'].join('\n');
    const tasks = parseTaskStamps(md);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].riskTier).toBe('high');
  });

  it('ParseTaskStamps_ExplicitBoundaryFalse_CapturedAsFalse', () => {
    const md = ['#### Task 2: x', '**Risk Tier:** medium', '**Boundary Touching:** false'].join('\n');
    expect(parseTaskStamps(md)[0].boundaryTouching).toBe(false);
  });

  it('ParseTaskStamps_TestLayerStamp_Parsed', () => {
    const md = ['#### Task 2: x', '**Risk Tier:** high', '**Test Layer:** integration'].join('\n');
    expect(parseTaskStamps(md)[0].testLayer).toBe('integration');
  });

  it('ParseTaskStamps_BulletFileList_ExtractedViaProductionExtractor', () => {
    const md = [
      '#### Task 001: x',
      '**Risk Tier:** medium',
      '**Files:**',
      '- `src/events/schemas.ts`',
      '- `src/events/schemas.test.ts`',
      '**Dependencies:** None',
    ].join('\n');
    const [task] = parseTaskStamps(md);
    expect(task.files).toEqual([
      'src/events/schemas.ts',
      'src/events/schemas.test.ts',
    ]);
  });

  /** The value `low-priority` must not read as `low`. A malformed stamp falls through to heuristic derivation. */
  it('ParseTaskStamps_MalformedTierValue_FallsThroughToUndefined', () => {
    const md = ['#### Task 9: x', '**Risk Tier:** low-priority'].join('\n');
    expect(parseTaskStamps(md)[0].riskTier).toBeUndefined();
  });

  it('ParseTaskStamps_SectionHeaderEndsBlock_StampsDoNotBleed', () => {
    const md = [
      '#### Task 001: first',
      '**Risk Tier:** low',
      '## Appendix',
      '**Risk Tier:** high — narrative mention, not a task stamp',
    ].join('\n');
    const tasks = parseTaskStamps(md);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].riskTier).toBe('low');
  });

  /** The `### Tasks` line has no id, so it is a section header and not a task. */
  it('ParseTaskStamps_TasksSectionHeader_NotParsedAsTask', () => {
    const md = ['### Tasks', '#### Task 001: real', '**Risk Tier:** medium'].join('\n');
    const tasks = parseTaskStamps(md);
    expect(tasks).toHaveLength(1);
    expect(tasks[0].id).toBe('001');
  });

  it('ParseTaskStamps_MultipleTasks_EachBlockScopedIndependently', () => {
    const md = [
      '#### Task 001: a',
      '**Risk Tier:** high · **Boundary Touching:** true',
      '#### Task 002: b',
      '**Risk Tier:** low',
    ].join('\n');
    const tasks = parseTaskStamps(md);
    expect(tasks.map((t) => t.riskTier)).toEqual(['high', 'low']);
    expect(tasks.map((t) => t.boundaryTouching)).toEqual([true, undefined]);
  });
});

describe('stampForTask', () => {
  const stamps = parseTaskStamps(
    ['#### Task 001: a', '**Risk Tier:** high', '#### Task 012: b', '**Risk Tier:** medium'].join('\n'),
  );

  it('StampForTask_CanonicalIdMatch_MatchesAcrossSpellings', () => {
    expect(stampForTask(stamps, 'task-001')?.riskTier).toBe('high');
    expect(stampForTask(stamps, 'T001')?.riskTier).toBe('high');
    expect(stampForTask(stamps, '001')?.riskTier).toBe('high');
    expect(stampForTask(stamps, 'Task 012')?.riskTier).toBe('medium');
  });

  it('StampForTask_UnknownId_ReturnsUndefined', () => {
    expect(stampForTask(stamps, '999')).toBeUndefined();
  });
});

/**
 * `extractDependencies` reads only the `**Dependencies:**` line. One regex matches ids with or without the hyphen, and there is no digit fallback.
 * It returns ids as written, and a reader compares the canonical forms.
 */
describe('extractDependencies', () => {
  it('extractDependencies_ThyphenIdFormat_ReturnsTIds', () => {
    const block = `### Task T-XX: example

**Description:** sample task body that should be ignored by the dependency
parser entirely. Numbers like 24 in prose must not leak.

**Dependencies:** T-001, T-002
**Parallelizable:** No`;

    expect(extractDependencies(block)).toEqual(['T-001', 'T-002']);
  });

  /** The ids come back as written, with no hyphen added. */
  it('extractDependencies_NoHyphenIdFormat_ReturnsTIds', () => {
    const block = `### Task TXX: example

**Description:** sample task body.

**Dependencies:** T001, T002
**Parallelizable:** No`;

    expect(extractDependencies(block)).toEqual(['T001', 'T002']);
  });

  /** A dependency line with `GetCslSloRollup24h` in its prose must not give `24` as a dependency. */
  it('extractDependencies_NarrativeContainsRollup24h_DoesNotExtract24', () => {
    const block = `### Task 033: SLO sample-size dashboard panel

**Description:** add a Grafana panel.

**Dependencies:** T002 (\`GetCslSloRollup24h\` exposes sample size per SLO)
**Parallelizable:** No`;

    const deps = extractDependencies(block);
    expect(deps).toEqual(['T002']);
    expect(deps).not.toContain('24');
  });

  it('extractDependencies_NoTIdsAtAll_ReturnsEmptyArray', () => {
    const block = `### Task T-01: example

**Description:** sample.

**Dependencies:** none
**Parallelizable:** No`;

    expect(extractDependencies(block)).toEqual([]);
  });

  /** With an empty dependency line, the parser does not scan the other lines of the block for digits. */
  it('extractDependencies_DigitsInOtherLines_NotExtracted', () => {
    const block = `### Task T-01: build the 2024 rollup pipeline

**Description:** Process 1000 records per second from the 24-hour buffer.

**Files:**
- \`src/v1/api-2024.ts\`

**Dependencies:**
**Parallelizable:** No`;

    expect(extractDependencies(block)).toEqual([]);
  });
});

/**
 * `extractFiles` accepts a backtick-quoted token as a file only when its extension is on `FILE_EXTENSION_ALLOWLIST`.
 * A record field in prose, such as `imageProvenance.isFirstParty`, is not a file.
 */
describe('extractFiles', () => {
  it('extractFiles_DottedIdentifierLikeFieldName_NotMatched', () => {
    const block = `### Task T-01: example

**Goal:** When the upstream signal flips, propagate \`imageProvenance.isFirstParty\`
through the projection so downstream consumers see the change without polling.

**Files:**
- \`src/projection/provenance.ts\`

**Dependencies:** None
**Parallelizable:** Yes`;

    const files = extractFiles(block);
    expect(files).not.toContain('imageProvenance.isFirstParty');
  });

  /** The `**Files:**` section ends at the next heading of either depth. A path in a later four-hash sub-section must not join the file list. */
  it('extractFiles_FourHashSubHeaderTerminatesScan_NoLeak', () => {
    const block = `#### Task 05: example

**Files:**
- \`src/real.ts\`

#### Acceptance criteria
- The change must not scrape \`src/leaked.ts\` from this sub-section.`;

    const files = extractFiles(block);
    expect(files).toContain('src/real.ts');
    expect(files).not.toContain('src/leaked.ts');
  });

  it('extractFiles_KnownExtension_Matched', () => {
    const block = `### Task T-01: example

**Goal:** Author the module, the config, and the readme entry.

**Files:**
- \`src/foo.ts\`
- \`config.json\`
- \`README.md\`

**Dependencies:** None
**Parallelizable:** No`;

    const files = extractFiles(block);
    expect(files).toContain('src/foo.ts');
    expect(files).toContain('config.json');
    expect(files).toContain('README.md');
  });

  /** The allowlist is closed. A token with another suffix does not match, even when it looks like a path. */
  it('extractFiles_UnknownExtension_NotMatched', () => {
    const block = `### Task T-01: example

**Goal:** Reference an unknown-suffix token.

The token \`some.unknownext\` appears in prose but is not a real file path
the validator should treat as a target.

**Dependencies:** None
**Parallelizable:** No`;

    const files = extractFiles(block);
    expect(files).not.toContain('some.unknownext');
  });

  /** Paths on the same line as the `**Files:**` header count. */
  it('extractFiles_InlineFilesHeader_CapturesPathOnSameLine', () => {
    const block = `### Task T-01: example

**Goal:** Inline files header.

**Files:** \`src/inline-only.ts\`

**Dependencies:** None
**Parallelizable:** No`;

    const files = extractFiles(block);
    expect(files).toContain('src/inline-only.ts');
  });

  it('extractFiles_InlineFilesHeader_MultiplePaths_AllCaptured', () => {
    const block = `### Task T-02: example

**Goal:** Multiple inline paths.

**Files:** \`src/a.ts\`, \`src/b.ts\`, \`config.json\`

**Dependencies:** None
**Parallelizable:** No`;

    const files = extractFiles(block);
    expect(files).toContain('src/a.ts');
    expect(files).toContain('src/b.ts');
    expect(files).toContain('config.json');
  });

  /**
   * An explicit `**Files:**` section is authoritative, even with no path.
   * The parser must not pick up other backtick paths in the body, or the report shows false parallel conflicts.
   */
  it('ExtractFiles_ExplicitFilesNone_ReturnsEmptyAndSkipsFallback', () => {
    const block = `### Task T-99: pure prose / docs task

**Goal:** Update the narrative description in the README so it reflects
the renamed module \`unrelated.ts\` mentioned in the prior commit. Also
clarify the snippet about \`example.json\` from earlier docs.

**Files:** none

**Tests:**
- [RED] \`Doc_Update_NoFiles\`

**Dependencies:** None
**Parallelizable:** Yes`;

    const files = extractFiles(block);
    expect(files).not.toContain('unrelated.ts');
    expect(files).not.toContain('example.json');
    expect(files).toEqual([]);
  });

  /** With no `**Files:**` header, the parser scans the whole block for allowlisted paths. */
  it('ExtractFiles_NoFilesSection_FallsBackToWholeBlockInference', () => {
    const block = `### Task T-50: legacy shape, no Files header

**Goal:** Edit \`src/legacy.ts\` and \`src/legacy.test.ts\` to reflect
the new contract.

**Tests:**
- [RED] \`Legacy_Contract_Honored\`

**Dependencies:** None
**Parallelizable:** No`;

    const files = extractFiles(block);
    expect(files).toContain('src/legacy.ts');
    expect(files).toContain('src/legacy.test.ts');
  });
});
