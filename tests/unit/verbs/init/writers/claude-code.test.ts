/** Verifies local Claude Code command, skill and orientation deployment. */

import { describe, it, expect } from 'vitest';
import * as path from 'node:path';
import { claudeCodeWriter, writeClaudeCode, ClaudeCodeWriter, type OnrampSeam } from '../../../../../src/verbs/init/writers/claude-code.js';
import { makeStubWriterDeps } from '../../../../../src/verbs/init/probes.js';
import type { WriterFs } from '../../../../../src/verbs/init/probes.js';
import type { WriteOptions } from '../../../../../src/verbs/init/writers/writer.js';

/** In-memory filesystem for testing. It records writes and renames. A path is a directory when `mkdir` created it or a stored file is under it. */
function makeMemFs(files: Record<string, string> = {}): WriterFs & {
  readonly written: Record<string, string>;
  readonly renames: Array<{ from: string; to: string }>;
  readonly mkdirs: string[];
  readonly copies: Array<{ src: string; dest: string }>;
} {
  const store: Record<string, string> = { ...files };
  const written: Record<string, string> = {};
  const renames: Array<{ from: string; to: string }> = [];
  const mkdirs: string[] = [];
  const copies: Array<{ src: string; dest: string }> = [];
  const dirs = new Set<string>();

  return {
    written,
    renames,
    mkdirs,
    copies,
    readFile: async (p: string) => {
      if (p in store) return store[p];
      const err = new Error(`ENOENT: ${p}`);
      (err as NodeJS.ErrnoException).code = 'ENOENT';
      throw err;
    },
    writeFile: async (p: string, content: string) => {
      store[p] = content;
      written[p] = content;
    },
    mkdir: async (p: string, _opts?: { recursive?: boolean }) => {
      mkdirs.push(p);
      dirs.add(p);
    },
    stat: async (p: string) => {
      const prefix = p.endsWith('/') ? p : p + '/';
      const isImplicitDir = dirs.has(p) || Object.keys(store).some((k) => k.startsWith(prefix));
      if (p in store || isImplicitDir) {
        return {
          isDirectory: () => isImplicitDir,
          isFile: () => p in store,
        };
      }
      const err = new Error(`ENOENT: ${p}`);
      (err as NodeJS.ErrnoException).code = 'ENOENT';
      throw err;
    },
    rename: async (oldPath: string, newPath: string) => {
      renames.push({ from: oldPath, to: newPath });
      if (oldPath in store) {
        store[newPath] = store[oldPath];
        delete store[oldPath];
      }
    },
    copyFile: async (src: string, dest: string) => {
      copies.push({ src, dest });
      if (src in store) {
        store[dest] = store[src];
      }
    },
    readdir: async (p: string) => {
      const entries: string[] = [];
      const prefix = p.endsWith('/') ? p : p + '/';
      for (const key of Object.keys(store)) {
        if (key.startsWith(prefix)) {
          const rest = key.slice(prefix.length);
          const segment = rest.split('/')[0];
          if (segment && !entries.includes(segment)) {
            entries.push(segment);
          }
        }
      }
      return entries;
    },
  };
}

function defaultOptions(overrides?: Partial<WriteOptions>): WriteOptions {
  return {
    projectRoot: '/project',
    nonInteractive: false,
    forceOverwrite: false,
    ...overrides,
  };
}

describe('claudeCodeWriter', () => {
  it('ClaudeCodeWriter_RuntimeIsClaudeCode', () => {
    expect(claudeCodeWriter.runtime).toBe('claude-code');
  });

  it('ClaudeCodeWriter_IgnoresHostRegistrationAndCopiesCommands', async () => {
    const userRegistration = '/home/user/.claude.json';
    const projectRegistration = '/project/.mcp.json';
    const invalidJson = '{';
    const fs = makeMemFs({
      [userRegistration]: invalidJson,
      [projectRegistration]: invalidJson,
      '/project/commands/workflow.md': '# Local workflow',
    });
    const deps = makeStubWriterDeps({ fs, home: () => '/home/user', cwd: () => '/project' });

    const result = await claudeCodeWriter.write(deps, defaultOptions());

    expect(result.status).toBe('written');
    expect(result.componentsWritten).toContain('commands');
    expect(await fs.readFile(userRegistration)).toBe(invalidJson);
    expect(await fs.readFile(projectRegistration)).toBe(invalidJson);
  });

  it('ClaudeCodeWriter_WithCommandsInProject_CopiesCommandsToClaudeHome', async () => {
    const fs = makeMemFs({
      '/project/commands/workflow.md': '# Workflow command',
      '/project/commands/review.md': '# Review command',
    });
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });

    const result = await claudeCodeWriter.write(deps, defaultOptions());

    expect(result.status).toBe('written');
    expect(result.componentsWritten).toContain('commands');
    expect(fs.copies.some((c) => c.dest.includes('.claude/commands/'))).toBe(true);
  });

  it('ClaudeCodeWriter_WithSkillsInProject_CopiesSkillsToClaudeHome', async () => {
    const fs = makeMemFs({
      '/project/skills/claude-code/workflow/SKILL.md': '# Workflow skill',
      '/project/skills/claude-code/review/SKILL.md': '# Review skill',
    });
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });

    const result = await claudeCodeWriter.write(deps, defaultOptions());

    expect(result.status).toBe('written');
    expect(result.componentsWritten).toContain('skills');
    expect(fs.copies.some((c) => c.dest.includes('.claude/skills/'))).toBe(true);
  });

  it('ClaudeCodeWriter_CommandsCopied_CreatesTargetDirectory', async () => {
    const fs = makeMemFs({
      '/project/commands/help.md': '# Help',
    });
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });

    await claudeCodeWriter.write(deps, defaultOptions());

    expect(fs.mkdirs).toContain('/home/user/.claude/commands');
  });

  it('ClaudeCodeWriter_SkillsCopied_CreatesTargetDirectory', async () => {
    const fs = makeMemFs({
      '/project/skills/claude-code/test/SKILL.md': '# Test',
    });
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });

    await claudeCodeWriter.write(deps, defaultOptions());

    expect(fs.mkdirs).toContain('/home/user/.claude/skills');
  });

  it('ClaudeCodeWriter_SkippedMcpButHasContent_StillDeploysContent', async () => {
    const existingConfig = JSON.stringify({
      mcpServers: { remit: { type: 'stdio', command: 'node', args: ['old.js'] } },
    });
    const fs = makeMemFs({
      '/home/user/.claude.json': existingConfig,
      '/project/commands/workflow.md': '# Workflow',
      '/project/skills/claude-code/workflow/SKILL.md': '# Skill',
    });
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });

    const result = await claudeCodeWriter.write(deps, defaultOptions());

    expect(result.status).toBe('written');
    expect(result.componentsWritten).not.toContain('mcp-config');
    expect(result.componentsWritten).toContain('commands');
    expect(result.componentsWritten).toContain('skills');
  });

  it('ClaudeCodeWriter_NothingToDo_ReturnsSkipped', async () => {
    const existingConfig = JSON.stringify({
      mcpServers: { remit: { type: 'stdio', command: 'node', args: ['old.js'] } },
    });
    const fs = makeMemFs({
      '/home/user/.claude.json': existingConfig,
    });
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });

    const result = await claudeCodeWriter.write(deps, defaultOptions());

    expect(result.status).toBe('skipped');
    expect(result.componentsWritten).toEqual([]);
  });

  /** The default seam does nothing for an absent project root, so the in-memory tests never touch the disk for the on-ramp phase. */
  it('ClaudeCodeWriter_NonexistentProjectRoot_SkipsOnramp', async () => {
    const fs = makeMemFs();
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });

    const result = await claudeCodeWriter.write(deps, defaultOptions());

    expect(result.componentsWritten).not.toContain('onramp');
  });
});

describe('claudeCodeWriter on-ramp phase (DR-5)', () => {
  it('ClaudeCodeWriter_OnrampWrote_AddsOnrampComponent', async () => {
    const fs = makeMemFs();
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });
    const onramp: OnrampSeam = () => ({ wrote: true, failed: false, warnings: [] });

    const result = await writeClaudeCode(deps, defaultOptions(), onramp);

    expect(result.status).toBe('written');
    expect(result.componentsWritten).toContain('onramp');
    expect(result.onrampFailed).toBeUndefined();
  });

  /**
   * A failed AGENTS.md on-ramp write does not change the overall status, which stays `written`.
   * The result must set `onrampFailed`, so the onboard reconcile gate keeps the retired hooks in place.
   */
  it('ClaudeCodeWriter_OnrampFailed_ReportsUnwrittenBlock', async () => {
    const fs = makeMemFs();
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });
    const onramp: OnrampSeam = () => ({
      wrote: false,
      failed: true,
      warnings: ['Failed to write the Remit managed block to /project/AGENTS.md.'],
    });

    const result = await writeClaudeCode(deps, defaultOptions(), onramp);

    expect(result.status).toBe('skipped');
    expect(result.componentsWritten).not.toContain('onramp');
    expect(result.onrampFailed).toBe(true);
  });

  it('ClaudeCodeWriter_OnrampWarnings_SurfaceInResult', async () => {
    const fs = makeMemFs();
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });
    const onramp: OnrampSeam = () => ({
      wrote: true,
      failed: false,
      warnings: ['AGENTS.md is near the Codex 32 KiB cap'],
    });

    const result = await writeClaudeCode(deps, defaultOptions(), onramp);

    expect(result.warnings?.some((w) => /Codex/.test(w))).toBe(true);
  });

  it('ClaudeCodeWriter_ClassSeamInjection_ThreadsThrough', async () => {
    const fs = makeMemFs();
    const deps = makeStubWriterDeps({
      fs,
      home: () => '/home/user',
      cwd: () => '/project',
    });
    const writer = new ClaudeCodeWriter(() => ({ wrote: true, failed: false, warnings: [] }));

    const result = await writer.write(deps, defaultOptions());

    expect(result.componentsWritten).toContain('onramp');
  });
});
