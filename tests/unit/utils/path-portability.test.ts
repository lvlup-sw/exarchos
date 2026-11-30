/**
 * Production code resolves the state directory through `utils/paths.ts`, with no
 * hardcoded `~/.claude/` path. The suite checks the `state-store.ts` re-export, scans
 * `src/` for hardcoded path constructions, and checks that schema descriptions name no platform.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import * as fs from 'node:fs';
import * as path from 'node:path';
import os from 'node:os';

describe('CLI resolveStateDir re-export', () => {
  beforeEach(() => {
    vi.spyOn(os, 'homedir').mockReturnValue('/home/testuser');
    vi.stubEnv('WORKFLOW_STATE_DIR', '');
    vi.stubEnv('CLAUDE_PLUGIN_ROOT', '');
    vi.stubEnv('EXARCHOS_PLUGIN_ROOT', '');
    vi.stubEnv('XDG_STATE_HOME', '');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('CLI resolveStateDir returns same result as utils/paths resolveStateDir', async () => {
    const { resolveStateDir: cliResolver } = await import('../../../src/index.js');
    const { resolveStateDir: utilsResolver } = await import('../../../src/utils/paths.js');
    await expect(cliResolver()).resolves.toBe(utilsResolver());
  });

  it('CLI resolveStateDir respects XDG_STATE_HOME (cascade level 3)', async () => {
    vi.stubEnv('XDG_STATE_HOME', '/xdg/state');
    const { resolveStateDir: cliResolver } = await import('../../../src/index.js');
    await expect(cliResolver()).resolves.toBe('/xdg/state/exarchos/state');
  });

  it('CLI resolveStateDir returns universal default (cascade level 4)', async () => {
    const { resolveStateDir: cliResolver } = await import('../../../src/index.js');
    await expect(cliResolver()).resolves.toBe('/home/testuser/.exarchos/state');
  });
});

/**
 * `findHardcodedPaths` scans production TypeScript outside the central path resolver.
 */
describe('no hardcoded ~/.claude/ path constructions in production code', () => {
  const srcDir = path.resolve(__dirname, '../../../src');

  function findHardcodedPaths(dir: string): Array<{ file: string; line: number; content: string }> {
    const violations: Array<{ file: string; line: number; content: string }> = [];
    const patterns = [
      /['"]\.claude['"],\s*['"]workflow-state['"]/,
      /['"]\.claude['"],\s*['"]teams['"]/,
      /['"]\.claude['"],\s*['"]tasks['"]/,
    ];

    function walk(currentDir: string): void {
      const entries = fs.readdirSync(currentDir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === 'node_modules' || entry.name === 'dist') continue;
          walk(fullPath);
        } else if (
          entry.name.endsWith('.ts') &&
          !entry.name.endsWith('.test.ts') &&
          !entry.name.endsWith('.d.ts') &&
          fullPath !== path.resolve(srcDir, 'utils', 'paths.ts')
        ) {
          const content = fs.readFileSync(fullPath, 'utf-8');
          const lines = content.split('\n');
          for (let i = 0; i < lines.length; i++) {
            for (const pattern of patterns) {
              if (pattern.test(lines[i])) {
                violations.push({
                  file: path.relative(srcDir, fullPath),
                  line: i + 1,
                  content: lines[i].trim(),
                });
              }
            }
          }
        }
      }
    }

    walk(dir);
    return violations;
  }

  it('no hardcoded workflow-state path constructions remain', () => {
    const violations = findHardcodedPaths(srcDir);
    const workflowStateViolations = violations.filter((v) =>
      v.content.includes('workflow-state'),
    );
    expect(workflowStateViolations).toEqual([]);
  });

  it('no hardcoded teams path constructions remain', () => {
    const violations = findHardcodedPaths(srcDir);
    const teamsViolations = violations.filter((v) =>
      v.content.includes("'teams'") || v.content.includes('"teams"'),
    );
    expect(teamsViolations).toEqual([]);
  });

  it('no hardcoded tasks path constructions remain', () => {
    const violations = findHardcodedPaths(srcDir);
    const tasksViolations = violations.filter((v) =>
      (v.content.includes("'tasks'") || v.content.includes('"tasks"')) && v.content.includes('.claude'),
    );
    expect(tasksViolations).toEqual([]);
  });
});

describe('schema descriptions are platform-neutral', () => {
  it('SessionTaggedData.sessionId does not mention Claude Code', async () => {
    const { SessionTaggedData } = await import('../../../src/events/schemas.js');
    const shape = SessionTaggedData.shape;
    const sessionIdDesc = shape.sessionId.description;
    expect(sessionIdDesc).not.toContain('Claude Code');
    expect(sessionIdDesc).toBe('Session identifier');
  });

  /** The test reads only the Zod description of `agentId`. When the field has none, the test asserts nothing. */
  it('TaskSchema.agentId comment does not mention Claude Code', async () => {
    const { TaskSchema } = await import('../../../src/workflow/schemas.js');
    const shape = TaskSchema.shape;
    const agentIdDesc = shape.agentId.description;
    if (agentIdDesc) {
      expect(agentIdDesc).not.toContain('Claude Code');
    }
  });

});
