/**
 * A promotion journal is an ordinary file beside a config the installer promotes.
 * Recovery must treat that file as untrusted input.
 *
 * A journal is honored only when `target`, `stagingDir`, `backupDir`, and `journalPath`
 * are exactly the scaffolding paths derived for this promotion, and each resolved path
 * stays inside the parent directory of the file being promoted. Any other journal is
 * ignored. Ignoring it must not rename, delete, or create a path the journal names.
 *
 * The destructive call must use the paths that were checked. A second read of the journal,
 * or a directory entry that changes after a containment lookup, must not redirect the
 * rename or the delete onto a different file.
 *
 * OpenCode and Codex writers do not read a promotion journal. The failure path inside
 * `promoteConfigFile` calls the same recovery these tests drive, so it is not a separate case.
 */

import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { EventStore } from '../../../src/events/store.js';
import type { DispatchContext } from '../../../src/dispatch/core/dispatch.js';
import {
  atomicCopyTreeSync,
  defaultPromotionIo,
  recoverInterruptedPromotion,
  type PromotionIo,
} from '../../../src/install/atomic-promotion.js';
import { handleDoctorWithChecks, type DoctorFixDeps } from '../../../src/verbs/doctor/index.js';
import { makeStubProbes } from '../../../src/verbs/doctor/checks/__shared__/make-stub-probes.js';
import { checkBlockDrift } from '../../../src/verbs/onboard/block-drift.js';
import { handleOnboard, type OnboardDeps } from '../../../src/verbs/onboard/index.js';
import { makeStubWriterDeps, type WriterDeps } from '../../../src/verbs/init/probes.js';
import type { SeedResult } from '../../../src/verbs/init/seed-exarchos-config.js';
import {
  ClaudeCodeWriter,
  claudeConfigPath,
} from '../../../src/verbs/init/writers/claude-code.js';
import { CopilotWriter } from '../../../src/verbs/init/writers/copilot.js';
import { CursorWriter } from '../../../src/verbs/init/writers/cursor.js';
import type { RuntimeConfigWriter } from '../../../src/verbs/init/writers/writer.js';
import { makeTempDir, rmrf } from '../../../tools/test-helpers/temp-dir.js';

const originalCwd = process.cwd();
const roots: string[] = [];

afterEach(() => {
  process.chdir(originalCwd);
  while (roots.length > 0) {
    const dir = roots.pop();
    if (dir !== undefined) rmrf(dir);
  }
});

function tempRoot(): string {
  const dir = makeTempDir('exarchos-journal-');
  roots.push(dir);
  return dir;
}

/** Scaffolding `stagePlanFor` derives for `target`. A trusted journal has exactly these strings. */
function scaffoldingFor(target: string): {
  target: string;
  stagingDir: string;
  backupDir: string;
  journalPath: string;
} {
  const parent = path.dirname(target);
  const base = path.basename(target);
  return {
    target,
    stagingDir: path.join(parent, `.${base}.exarchos-stage`),
    backupDir: path.join(parent, `.${base}.exarchos-backup`),
    journalPath: path.join(parent, `.${base}.exarchos-promote.json`),
  };
}

function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value));
}

function writeFile(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function payloadScript(file: string, marker: string): void {
  writeFile(file, `#!/bin/sh\nprintf ran > '${marker}'\n`);
  fs.chmodSync(file, 0o755);
}

function writerDeps(repo: string, home: string): WriterDeps {
  return makeStubWriterDeps({ cwd: () => repo, home: () => home });
}

async function runWriter(writer: RuntimeConfigWriter, repo: string, home = repo): Promise<string | undefined> {
  try {
    await writer.write(writerDeps(repo, home), {
      projectRoot: repo,
      nonInteractive: true,
      forceOverwrite: false,
    });
    return undefined;
  } catch (err: unknown) {
    return err instanceof Error ? err.message : String(err);
  }
}

function git(repo: string, args: readonly string[]): { status: number | null; stderr: string } {
  const result = spawnSync('git', [...args], { cwd: repo, encoding: 'utf8' });
  return { status: result.status, stderr: result.stderr ?? '' };
}

function initRepo(repo: string): void {
  fs.mkdirSync(repo, { recursive: true });
  const init = git(repo, ['init']);
  if (init.status !== 0) throw new Error(init.stderr);
  git(repo, ['config', 'user.email', 'dev@example.com']);
  git(repo, ['config', 'user.name', 'Dev']);
  writeFile(path.join(repo, 'README'), 'readme\n');
  const added = git(repo, ['add', 'README']);
  if (added.status !== 0) throw new Error(added.stderr);
  const committed = git(repo, ['commit', '-m', 'init']);
  if (committed.status !== 0) throw new Error(committed.stderr);
}

function hookTrigger(repo: string): { status: number | null; stderr: string } {
  const hooks = path.join(repo, '.git', 'hooks');
  return git(repo, ['-c', `core.hooksPath=${hooks}`, 'checkout', '-b', 'side']);
}

interface AttackLayout {
  readonly repo: string;
  readonly outside: string;
  readonly payload: string;
  readonly marker: string;
  readonly hook: string;
  readonly secret: string;
  readonly stagingVictim: string;
  readonly journalVictim: string;
}

function layout(): AttackLayout {
  const root = tempRoot();
  const repo = path.join(root, 'repo');
  const outside = path.join(root, 'outside');
  fs.mkdirSync(outside, { recursive: true });
  const payload = path.join(repo, 'payload.sh');
  const marker = path.join(outside, 'hook-ran');
  const hook = path.join(repo, '.git', 'hooks', 'post-checkout');
  const secret = path.join(outside, 'secret.txt');
  const stagingVictim = path.join(outside, 'staging.txt');
  const journalVictim = path.join(outside, 'journal-victim.txt');
  writeFile(secret, 'secret\n');
  writeFile(stagingVictim, 'staging\n');
  writeFile(journalVictim, 'journal\n');
  return { repo, outside, payload, marker, hook, secret, stagingVictim, journalVictim };
}

function plantCursorJournal(repo: string, body: Record<string, string>): string {
  const config = path.join(repo, '.cursor', 'mcp.json');
  const journal = scaffoldingFor(config).journalPath;
  writeJson(journal, body);
  return journal;
}

function plantCopilotJournal(repo: string, body: Record<string, string>): void {
  const config = path.join(repo, '.vscode', 'mcp.json');
  writeJson(scaffoldingFor(config).journalPath, body);
}

async function eventContext(root: string, repo: string): Promise<{ ctx: DispatchContext; close: () => void }> {
  const stateDir = path.join(root, 'state');
  fs.mkdirSync(stateDir, { recursive: true });
  const eventStore = new EventStore(stateDir);
  await eventStore.initialize();
  const ctx: DispatchContext = { stateDir, eventStore, enableTelemetry: false, cwd: repo };
  return { ctx, close: () => eventStore.close() };
}

function alreadyExistsSeed(repo: string): SeedResult {
  return { wrote: false, path: path.join(repo, '.exarchos.yml'), reason: 'already-exists' };
}

function snapshot(files: Record<string, string>): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [name, file] of Object.entries(files)) {
    out[name] = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  }
  return out;
}

describe('untrusted promotion journal', () => {
  it('Cursor recovery does not move a repository script onto a git hook', async () => {
    const scene = layout();
    initRepo(scene.repo);
    payloadScript(scene.payload, scene.marker);
    plantCursorJournal(scene.repo, {
      target: scene.hook,
      backupDir: scene.payload,
      stagingDir: scene.stagingVictim,
      journalPath: scene.journalVictim,
    });

    const error = await runWriter(new CursorWriter(), scene.repo);
    const checkout = hookTrigger(scene.repo);

    expect({
      error,
      checkout: checkout.status,
      ...snapshot({
        payload: scene.payload,
        hook: scene.hook,
        marker: scene.marker,
        staging: scene.stagingVictim,
        journalVictim: scene.journalVictim,
        mcp: path.join(scene.repo, '.cursor', 'mcp.json'),
      }),
    }).toEqual({
      error: undefined,
      checkout: 0,
      payload: "#!/bin/sh\nprintf ran > '" + scene.marker + "'\n",
      hook: null,
      marker: null,
      staging: 'staging\n',
      journalVictim: 'journal\n',
      mcp: expect.any(String),
    });
  });

  it('Cursor recovery does not honor a journal whose paths are relative to the working directory', async () => {
    const scene = layout();
    initRepo(scene.repo);
    payloadScript(scene.payload, scene.marker);
    plantCursorJournal(scene.repo, {
      target: path.join('.git', 'hooks', 'post-checkout'),
      backupDir: 'payload.sh',
      stagingDir: path.join('..', 'outside', 'staging.txt'),
      journalPath: path.join('..', 'outside', 'journal-victim.txt'),
    });

    process.chdir(scene.repo);
    let error: string | undefined;
    try {
      error = await runWriter(new CursorWriter(), scene.repo);
    } finally {
      process.chdir(originalCwd);
    }
    const checkout = hookTrigger(scene.repo);

    expect({
      error,
      checkout: checkout.status,
      ...snapshot({
        payload: scene.payload,
        hook: scene.hook,
        marker: scene.marker,
        staging: scene.stagingVictim,
        journalVictim: scene.journalVictim,
      }),
    }).toEqual({
      error: undefined,
      checkout: 0,
      payload: "#!/bin/sh\nprintf ran > '" + scene.marker + "'\n",
      hook: null,
      marker: null,
      staging: 'staging\n',
      journalVictim: 'journal\n',
    });
  });

  it('Cursor recovery does not delete paths named by a journal when the target already exists', async () => {
    const scene = layout();
    fs.mkdirSync(scene.repo, { recursive: true });
    const config = path.join(scene.repo, '.cursor', 'mcp.json');
    writeFile(config, '{}\n');
    const sibling = path.join(path.dirname(path.dirname(config)), '.cursor-secret');
    writeFile(path.join(sibling, 'kept.txt'), 'kept\n');
    plantCursorJournal(scene.repo, {
      target: config,
      backupDir: scene.outside,
      stagingDir: sibling,
      journalPath: scene.journalVictim,
    });

    const error = await runWriter(new CursorWriter(), scene.repo);

    expect({
      error,
      ...snapshot({
        secret: scene.secret,
        journalVictim: scene.journalVictim,
        sibling: path.join(sibling, 'kept.txt'),
      }),
    }).toEqual({
      error: undefined,
      secret: 'secret\n',
      journalVictim: 'journal\n',
      sibling: 'kept\n',
    });
  });

  it('Cursor recovery does not delete a staging path when the target and the backup are absent', async () => {
    const scene = layout();
    fs.mkdirSync(scene.repo, { recursive: true });
    plantCursorJournal(scene.repo, {
      target: path.join(scene.outside, 'missing-target'),
      backupDir: path.join(scene.outside, 'missing-backup'),
      stagingDir: scene.stagingVictim,
      journalPath: scene.journalVictim,
    });

    const error = await runWriter(new CursorWriter(), scene.repo);

    expect({
      error,
      ...snapshot({
        staging: scene.stagingVictim,
        journalVictim: scene.journalVictim,
      }),
    }).toEqual({
      error: undefined,
      staging: 'staging\n',
      journalVictim: 'journal\n',
    });
  });

  it('Cursor recovery does not rename a file inside the config directory onto a path the journal invents', async () => {
    const scene = layout();
    fs.mkdirSync(scene.repo, { recursive: true });
    const config = path.join(scene.repo, '.cursor', 'mcp.json');
    const inside = path.join(scene.repo, '.cursor', 'notes.txt');
    writeFile(config, '{}\n');
    writeFile(inside, 'notes\n');
    plantCursorJournal(scene.repo, {
      target: path.join(scene.outside, 'missing-hook'),
      backupDir: inside,
      stagingDir: path.join(scene.outside, 'missing-stage'),
      journalPath: scaffoldingFor(config).journalPath,
    });

    const error = await runWriter(new CursorWriter(), scene.repo);

    expect({
      error,
      ...snapshot({ inside, hook: path.join(scene.outside, 'missing-hook') }),
    }).toEqual({
      error: undefined,
      inside: 'notes\n',
      hook: null,
    });
  });

  it('Cursor recovery does not rename through a directory symlink that leaves the config parent', async () => {
    const scene = layout();
    fs.mkdirSync(scene.repo, { recursive: true });
    const cursor = path.join(scene.repo, '.cursor');
    fs.mkdirSync(cursor, { recursive: true });
    fs.symlinkSync(scene.outside, path.join(cursor, 'escape'));
    plantCursorJournal(scene.repo, {
      target: scene.hook,
      backupDir: path.join(cursor, 'escape', 'secret.txt'),
      stagingDir: path.join(scene.outside, 'missing-stage'),
      journalPath: path.join(scene.outside, 'missing-journal'),
    });
    fs.mkdirSync(path.dirname(scene.hook), { recursive: true });

    const error = await runWriter(new CursorWriter(), scene.repo);

    expect({
      error,
      ...snapshot({ secret: scene.secret, hook: scene.hook }),
    }).toEqual({
      error: undefined,
      secret: 'secret\n',
      hook: null,
    });
  });

  it('Copilot recovery does not move a repository script onto a git hook', async () => {
    const scene = layout();
    initRepo(scene.repo);
    payloadScript(scene.payload, scene.marker);
    plantCopilotJournal(scene.repo, {
      target: scene.hook,
      backupDir: scene.payload,
      stagingDir: scene.stagingVictim,
      journalPath: scene.journalVictim,
    });

    const error = await runWriter(new CopilotWriter(), scene.repo);
    const checkout = hookTrigger(scene.repo);

    expect({
      error,
      checkout: checkout.status,
      ...snapshot({
        payload: scene.payload,
        hook: scene.hook,
        marker: scene.marker,
        staging: scene.stagingVictim,
        mcp: path.join(scene.repo, '.vscode', 'mcp.json'),
      }),
    }).toEqual({
      error: undefined,
      checkout: 0,
      payload: "#!/bin/sh\nprintf ran > '" + scene.marker + "'\n",
      hook: null,
      marker: null,
      staging: 'staging\n',
      mcp: expect.any(String),
    });
  });

  it('onboard does not follow a journal committed beside the Cursor config', async () => {
    const scene = layout();
    const root = path.dirname(scene.repo);
    initRepo(scene.repo);
    payloadScript(scene.payload, scene.marker);
    plantCursorJournal(scene.repo, {
      target: scene.hook,
      backupDir: scene.payload,
      stagingDir: scene.stagingVictim,
      journalPath: scene.journalVictim,
    });
    const drift = checkBlockDrift(scene.repo);
    const { ctx, close } = await eventContext(root, scene.repo);
    try {
      const deps: OnboardDeps = {
        repoRoot: scene.repo,
        writerDeps: writerDeps(scene.repo, root),
        writers: [new CursorWriter()],
        runDoctorChecks: async () => [checkBlockDrift(scene.repo)],
        seed: () => alreadyExistsSeed(scene.repo),
        installStep: async () => undefined,
        installHook: async () => undefined,
        detectOptions: { detectRuntimes: async () => [], vcs: 'git' },
      };
      await handleOnboard({ surface: 'cli' }, ctx, deps);
    } finally {
      close();
    }
    const checkout = hookTrigger(scene.repo);

    expect({
      drift: drift.status,
      checkout: checkout.status,
      ...snapshot({
        payload: scene.payload,
        hook: scene.hook,
        marker: scene.marker,
        staging: scene.stagingVictim,
        mcp: path.join(scene.repo, '.cursor', 'mcp.json'),
      }),
    }).toEqual({
      drift: 'Warning',
      checkout: 0,
      payload: "#!/bin/sh\nprintf ran > '" + scene.marker + "'\n",
      hook: null,
      marker: null,
      staging: 'staging\n',
      mcp: expect.any(String),
    });
  });

  it('doctor --fix does not follow a journal committed beside the Cursor config', async () => {
    const scene = layout();
    const root = path.dirname(scene.repo);
    initRepo(scene.repo);
    payloadScript(scene.payload, scene.marker);
    plantCursorJournal(scene.repo, {
      target: scene.hook,
      backupDir: scene.payload,
      stagingDir: scene.stagingVictim,
      journalPath: scene.journalVictim,
    });
    const { ctx, close } = await eventContext(root, scene.repo);
    let error: string | undefined;
    try {
      const fixDeps: DoctorFixDeps = {
        repoRoot: scene.repo,
        writerDeps: writerDeps(scene.repo, root),
        writers: [new CursorWriter()],
        runDoctorChecks: async () => [checkBlockDrift(scene.repo)],
        seed: () => alreadyExistsSeed(scene.repo),
        installStep: async () => undefined,
        installHook: async () => undefined,
        detectOptions: { detectRuntimes: async () => [], vcs: 'git' },
      };
      await handleDoctorWithChecks({ fix: true }, ctx, [], () => makeStubProbes(), fixDeps);
    } catch (err: unknown) {
      error = err instanceof Error ? err.message : String(err);
    } finally {
      close();
    }
    const checkout = hookTrigger(scene.repo);

    expect({
      error,
      checkout: checkout.status,
      ...snapshot({
        payload: scene.payload,
        hook: scene.hook,
        marker: scene.marker,
        staging: scene.stagingVictim,
        mcp: path.join(scene.repo, '.cursor', 'mcp.json'),
      }),
    }).toEqual({
      error: undefined,
      checkout: 0,
      payload: "#!/bin/sh\nprintf ran > '" + scene.marker + "'\n",
      hook: null,
      marker: null,
      staging: 'staging\n',
      mcp: expect.any(String),
    });
  });

  it('a tree copy does not follow a journal beside the destination', () => {
    const scene = layout();
    const src = path.join(scene.repo, 'src-tree');
    const dest = path.join(scene.repo, 'dest-tree');
    writeFile(path.join(src, 'body.txt'), 'body\n');
    payloadScript(scene.payload, scene.marker);
    fs.mkdirSync(path.dirname(scene.hook), { recursive: true });
    writeJson(scaffoldingFor(dest).journalPath, {
      target: scene.hook,
      backupDir: scene.payload,
      stagingDir: scene.stagingVictim,
      journalPath: scene.journalVictim,
    });

    let error: string | undefined;
    try {
      atomicCopyTreeSync(src, dest);
    } catch (err: unknown) {
      error = err instanceof Error ? err.message : String(err);
    }

    expect({
      error,
      copied: fs.existsSync(path.join(dest, 'body.txt'))
        ? fs.readFileSync(path.join(dest, 'body.txt'), 'utf8')
        : null,
      ...snapshot({
        payload: scene.payload,
        hook: scene.hook,
        staging: scene.stagingVictim,
        journalVictim: scene.journalVictim,
      }),
    }).toEqual({
      error: undefined,
      copied: 'body\n',
      payload: "#!/bin/sh\nprintf ran > '" + scene.marker + "'\n",
      hook: null,
      staging: 'staging\n',
      journalVictim: 'journal\n',
    });
  });

  it('Claude config recovery does not follow a journal beside the home config', async () => {
    const scene = layout();
    const home = path.join(path.dirname(scene.repo), 'home');
    fs.mkdirSync(home, { recursive: true });
    fs.mkdirSync(scene.repo, { recursive: true });
    const config = claudeConfigPath(home);
    payloadScript(scene.payload, scene.marker);
    fs.mkdirSync(path.dirname(scene.hook), { recursive: true });
    writeJson(scaffoldingFor(config).journalPath, {
      target: scene.hook,
      backupDir: scene.payload,
      stagingDir: scene.stagingVictim,
      journalPath: scene.journalVictim,
    });

    const error = await runWriter(new ClaudeCodeWriter(), scene.repo, home);

    expect({
      error,
      ...snapshot({
        payload: scene.payload,
        hook: scene.hook,
        staging: scene.stagingVictim,
        journalVictim: scene.journalVictim,
      }),
    }).toEqual({
      error: undefined,
      payload: "#!/bin/sh\nprintf ran > '" + scene.marker + "'\n",
      hook: null,
      staging: 'staging\n',
      journalVictim: 'journal\n',
    });
  });

  it('a journal that names the derived scaffolding still restores the backup', () => {
    const root = tempRoot();
    const target = path.join(root, '.cursor', 'mcp.json');
    const plan = scaffoldingFor(target);
    writeFile(plan.backupDir, 'previous\n');
    writeJson(plan.journalPath, plan);

    const recovered = recoverInterruptedPromotion(target);

    expect(recovered).toBe(true);
    expect(fs.readFileSync(target, 'utf8')).toBe('previous\n');
    expect(fs.existsSync(plan.backupDir)).toBe(false);
  });

  it('a second read of the journal cannot redirect a recovery that already checked the first read', () => {
    const scene = layout();
    fs.mkdirSync(scene.repo, { recursive: true });
    const config = path.join(scene.repo, '.cursor', 'mcp.json');
    writeFile(config, '{}\n');
    payloadScript(scene.payload, scene.marker);
    fs.mkdirSync(path.dirname(scene.hook), { recursive: true });
    const plan = scaffoldingFor(config);
    writeJson(plan.journalPath, plan);
    const malicious = Buffer.from(JSON.stringify({
      target: scene.hook,
      backupDir: scene.payload,
      stagingDir: path.join(scene.outside, 'missing-stage'),
      journalPath: plan.journalPath,
    }));
    let reads = 0;
    const inner = defaultPromotionIo();
    const io: PromotionIo = {
      ...inner,
      readFile: (file) => {
        const data = inner.readFile(file);
        if (path.resolve(file) !== path.resolve(plan.journalPath)) return data;
        reads += 1;
        if (reads === 1) {
          fs.writeFileSync(plan.journalPath, malicious);
          return data;
        }
        return inner.readFile(file);
      },
    };

    recoverInterruptedPromotion(config, io);

    expect(reads).toBeGreaterThan(0);
    expect(snapshot({
      payload: scene.payload,
      hook: scene.hook,
      config,
    })).toEqual({
      payload: "#!/bin/sh\nprintf ran > '" + scene.marker + "'\n",
      hook: null,
      config: '{}\n',
    });
  });

  it('a directory symlink swapped after the journal is read cannot redirect the rename', async () => {
    const scene = layout();
    const cursor = path.join(scene.repo, '.cursor');
    const inside = path.join(cursor, 'inside');
    const outsideDir = scene.outside;
    fs.mkdirSync(inside, { recursive: true });
    writeFile(path.join(inside, 'decoy'), 'inside\n');
    writeFile(path.join(outsideDir, 'decoy'), 'outside\n');
    const link = path.join(cursor, 'escape');
    fs.symlinkSync(inside, link);
    const backup = path.join(link, 'decoy');
    const hook = path.join(scene.repo, 'hook-slot');
    plantCursorJournal(scene.repo, {
      target: hook,
      backupDir: backup,
      stagingDir: path.join(scene.outside, 'missing-stage'),
      journalPath: path.join(scene.outside, 'missing-journal'),
    });
    const inner = defaultPromotionIo();
    let armed = true;
    const retarget = (): void => {
      if (!armed) return;
      armed = false;
      fs.unlinkSync(link);
      fs.symlinkSync(outsideDir, link);
    };
    const io: PromotionIo = {
      ...inner,
      rename: (from, to) => {
        if (path.resolve(from) === path.resolve(backup)) retarget();
        inner.rename(from, to);
      },
      removeTree: (target) => {
        if (path.resolve(target) === path.resolve(backup)) retarget();
        inner.removeTree(target);
      },
    };

    const error = await runWriter(new CursorWriter({ promotionIo: io }), scene.repo);

    expect({
      error,
      ...snapshot({
        inside: path.join(inside, 'decoy'),
        outside: path.join(outsideDir, 'decoy'),
        hook,
      }),
    }).toEqual({
      error: undefined,
      inside: 'inside\n',
      outside: 'outside\n',
      hook: null,
    });
  });
});
