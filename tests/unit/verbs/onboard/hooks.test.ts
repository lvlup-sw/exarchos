/** Exercises cleanup of old Exarchos hooks with isolated host settings. */

import { describe, it, expect } from 'vitest';
import { mkdtemp, writeFile, mkdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { EventStore } from '../../../../src/events/store.js';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { buildWriterDeps } from '../../../../src/verbs/init/probes.js';
import type { WriterDeps } from '../../../../src/verbs/init/probes.js';

import { cleanupLegacyWiring } from '../../../../src/verbs/onboard/legacy-wiring.js';
import {
  removeRetiredHooks,
  RETIRED_HOOKS_CHECK_NAME,
  SESSION_START_SETTINGS_PATH,
} from '../../../../src/verbs/onboard/hooks.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

interface Fixture {
  readonly repoRoot: string;
  readonly home: string;
  readonly stateDir: string;
  readonly base: string;
  readonly ctx: DispatchContext;
  readonly eventStore: EventStore;
}

/** A temp repo + isolated home (the settings target) + isolated EventStore. */
async function createFixture(): Promise<Fixture> {
  const base = await mkdtemp(path.join(tmpdir(), 'onboard-hooks-'));
  const repoRoot = path.join(base, 'repo');
  const home = path.join(base, 'home');
  const stateDir = path.join(base, 'state');
  await mkdir(repoRoot, { recursive: true });
  await mkdir(home, { recursive: true });
  await writeFile(
    path.join(repoRoot, 'package.json'),
    JSON.stringify({ name: 'fixture', version: '0.0.0' }, null, 2),
    'utf8',
  );
  const eventStore = new EventStore(stateDir);
  await eventStore.initialize();
  const ctx: DispatchContext = { stateDir, eventStore, enableTelemetry: false };
  return { repoRoot, home, stateDir, base, ctx, eventStore };
}

async function cleanup(fx: Fixture): Promise<void> {
  await rmrfAsync(fx.base).catch(
    () => {},
  );
}

/** WriterDeps redirected so `home` points at the fixture home (settings target). */
function fixtureWriterDeps(fx: Fixture): WriterDeps {
  const real = buildWriterDeps();
  return { ...real, cwd: () => fx.repoRoot, home: () => fx.home };
}

/** The absolute settings path the installer/check target for this fixture. */
function settingsPath(fx: Fixture): string {
  return path.join(fx.home, SESSION_START_SETTINGS_PATH);
}

/** Read the fixture's settings.json (or undefined when not yet written). */
async function readSettings(fx: Fixture): Promise<Record<string, unknown> | undefined> {
  try {
    const raw = await readFile(settingsPath(fx), 'utf8');
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

/** Count command hooks under `event` whose command includes `marker`. */
function bindingCount(
  settings: Record<string, unknown> | undefined,
  event: string,
  marker: string,
): number {
  if (!settings) return 0;
  const hooks = settings.hooks as Record<string, unknown> | undefined;
  const groups = hooks?.[event];
  if (!Array.isArray(groups)) return 0;
  let count = 0;
  for (const group of groups) {
    const inner = (group as { hooks?: unknown })?.hooks;
    if (!Array.isArray(inner)) continue;
    for (const h of inner) {
      const cmd = (h as { command?: unknown })?.command;
      if (typeof cmd === 'string' && cmd.includes(marker)) count += 1;
    }
  }
  return count;
}

function hookCtx(fx: Fixture) {
  return { repoRoot: fx.repoRoot, surface: 'cli' as const, writerDeps: fixtureWriterDeps(fx) };
}

const REMOVE_STEP = {
  kind: 'hook' as const,
  surface: 'any' as const,
  key: RETIRED_HOOKS_CHECK_NAME,
  description: 'remove retired Exarchos hooks',
};

async function seedSettings(fx: Fixture, settings: unknown): Promise<void> {
  const sp = settingsPath(fx);
  await mkdir(path.dirname(sp), { recursive: true });
  await writeFile(sp, JSON.stringify(settings, null, 2), 'utf8');
}

describe('DR-7 retired-hook uninstall (removeRetiredHooks, Task 017)', () => {
  /**
   * Mixed case: the retired SessionStart and SessionEnd hooks sit next to a user hook and the retired SubagentStop binding.
   * Other top-level keys stay unchanged.
   */
  it('removeRetiredHooks_MixedSettings_RemovesOnlyOurs', async () => {
    const fx = await createFixture();
    try {
      await seedSettings(fx, {
        model: 'opus',
        hooks: {
          SessionStart: [
            {
              matcher: 'startup|resume',
              hooks: [{ type: 'command', command: "exarchos session-start --directive 'x'" }],
            },
          ],
          SessionEnd: [
            { matcher: 'auto', hooks: [{ type: 'command', command: 'exarchos session-end' }] },
          ],
          SubagentStop: [
            { matcher: '*', hooks: [{ type: 'command', command: 'exarchos subagent-stop' }] },
          ],
          PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'my-own-linter' }] }],
        },
      });

      await removeRetiredHooks(REMOVE_STEP, hookCtx(fx));

      const settings = await readSettings(fx);
      expect(bindingCount(settings, 'SessionStart', 'exarchos session-start')).toBe(0);
      expect(bindingCount(settings, 'SessionEnd', 'exarchos session-end')).toBe(0);
      expect(bindingCount(settings, 'SubagentStop', 'exarchos subagent-stop')).toBe(0);
      expect(bindingCount(settings, 'PreToolUse', 'my-own-linter')).toBe(1);
      expect(settings?.model).toBe('opus');
    } finally {
      await cleanup(fx);
    }
  });

  /** User-only case: with no Exarchos hooks, the remover keeps the user hooks. */
  it('removeRetiredHooks_UserOnly_LeavesUserHooksUntouched', async () => {
    const fx = await createFixture();
    try {
      await seedSettings(fx, {
        hooks: {
          PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: 'my-own-linter' }] }],
        },
      });

      await removeRetiredHooks(REMOVE_STEP, hookCtx(fx));

      const settings = await readSettings(fx);
      expect(bindingCount(settings, 'PreToolUse', 'my-own-linter')).toBe(1);
    } finally {
      await cleanup(fx);
    }
  });

  /** Already-clean case: with no settings file, removal does nothing and does not create a file. */
  it('removeRetiredHooks_AlreadyClean_NoWrite_Idempotent', async () => {
    const fx = await createFixture();
    try {
      await removeRetiredHooks(REMOVE_STEP, hookCtx(fx));
      const settings = await readSettings(fx);
      expect(settings).toBeUndefined();
    } finally {
      await cleanup(fx);
    }
  });

  /** Ours-only case, run twice. The first run removes the retired hooks, and the second run leaves the file byte-stable. */
  it('removeRetiredHooks_RepeatedRuns_Idempotent', async () => {
    const fx = await createFixture();
    try {
      await seedSettings(fx, {
        hooks: {
          SessionStart: [
            {
              matcher: 'startup|resume',
              hooks: [{ type: 'command', command: 'exarchos session-start --directive x' }],
            },
          ],
          SessionEnd: [
            { matcher: 'auto', hooks: [{ type: 'command', command: 'exarchos session-end' }] },
          ],
        },
      });

      await removeRetiredHooks(REMOVE_STEP, hookCtx(fx));
      const afterFirst = await readFile(settingsPath(fx), 'utf8');

      await removeRetiredHooks(REMOVE_STEP, hookCtx(fx));
      const afterSecond = await readFile(settingsPath(fx), 'utf8');

      const settings = JSON.parse(afterFirst) as Record<string, unknown>;
      expect(bindingCount(settings, 'SessionStart', 'exarchos session-start')).toBe(0);
      expect(bindingCount(settings, 'SessionEnd', 'exarchos session-end')).toBe(0);
      expect(afterSecond).toBe(afterFirst);
    } finally {
      await cleanup(fx);
    }
  });

  /** The `hook` seam sends the retired-hooks key to the remover, so `apply` reaches removal without a second seam. */
  it('removeRetiredHooks_ViaInstallHookDispatch_RemovesRetired', async () => {
    const fx = await createFixture();
    try {
      await seedSettings(fx, {
        hooks: {
          SessionStart: [
            {
              matcher: 'startup|resume',
              hooks: [{ type: 'command', command: 'exarchos session-start --directive x' }],
            },
          ],
        },
      });

      await cleanupLegacyWiring(REMOVE_STEP, hookCtx(fx));

      const settings = await readSettings(fx);
      expect(bindingCount(settings, 'SessionStart', 'exarchos session-start')).toBe(0);
    } finally {
      await cleanup(fx);
    }
  });

  /** The remover throws on a settings file that is not parseable, and the file stays byte for byte. */
  it('removeRetiredHooks_MalformedSettings_RefusesAndPreservesFile', async () => {
    const fx = await createFixture();
    try {
      const sp = settingsPath(fx);
      await mkdir(path.dirname(sp), { recursive: true });
      const malformed = '{ "hooks": not-json';
      await writeFile(sp, malformed, 'utf8');

      await expect(removeRetiredHooks(REMOVE_STEP, hookCtx(fx))).rejects.toThrow();

      const after = await readFile(sp, 'utf8');
      expect(after).toBe(malformed);
    } finally {
      await cleanup(fx);
    }
  });
});
