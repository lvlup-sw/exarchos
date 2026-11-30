/** Removes Exarchos hook commands written by older releases. */

import { join } from 'node:path';
import type { ApplyCtx } from '../../dispatch/core/onboarding/reconcile.js';
import type { PlanStep } from '../../dispatch/core/onboarding/types.js';
import type { WriterDeps } from '../init/probes.js';
import { publishTempFile } from '../../utils/atomic-write.js';

/** Path of the Claude Code user settings file, relative to `writerDeps.home()`. The doctor check and tests use the same export. */
export const SESSION_START_SETTINGS_PATH = join('.claude', 'settings.json');

/** The doctor-check key for removing legacy hook bindings. */
export const RETIRED_HOOKS_CHECK_NAME = 'retired-hooks-present';

/** Matches hook commands previously shipped by Exarchos. */
function commandIsRetired(command: unknown): boolean {
  return typeof command === 'string'
    && /^\s*exarchos\s+(?:session-start|session-end|subagent-stop|verify-worktree-boundary|run-tests|guard|task-gate|teammate-gate|subagent-context|pre-compact)(?:\s|$)/.test(command);
}

/** Settings paths written by Exarchos or used to scope its hook commands to one project. */
export function legacyHookSettingsPaths(home: string, projectRoot: string | undefined): string[] {
  return [...new Set([
    ...(home ? [join(home, SESSION_START_SETTINGS_PATH)] : []),
    ...(projectRoot ? [
      join(projectRoot, SESSION_START_SETTINGS_PATH),
      join(projectRoot, '.claude', 'settings.local.json'),
    ] : []),
  ])];
}

interface CommandHook {
  readonly type?: string;
  readonly command?: string;
  readonly timeout?: number;
}

interface HookGroup {
  readonly matcher?: string;
  readonly hooks?: CommandHook[];
}

interface HostSettings {
  hooks?: {
    SessionStart?: HookGroup[];
    SessionEnd?: HookGroup[];
    SubagentStop?: HookGroup[];
    [event: string]: unknown;
  } | undefined;
  [key: string]: unknown;
}

function isMissingPathError(err: unknown): boolean {
  if (typeof err !== 'object' || err === null || !('code' in err)) return false;
  const code = (err as { code?: string }).code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

/**
 * Reads the host settings. An absent file (ENOENT or ENOTDIR) gives `{}`.
 * It throws for an unreadable file, for invalid JSON, and for a JSON value that is not an object.
 * It does not return `{}` for these cases, because the caller then replaces the user settings with only the bindings.
 * `applyHookStep` catches the throw, leaves the step residual, and keeps the user file unchanged.
 */
async function readSettings(deps: WriterDeps, settingsPath: string): Promise<HostSettings> {
  let raw: string;
  try {
    raw = await deps.fs.readFile(settingsPath);
  } catch (err) {
    if (isMissingPathError(err)) return {};
    throw err;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(
      `Invalid JSON in ${settingsPath}; refusing to overwrite existing settings.`,
      { cause: err },
    );
  }
  if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
    return parsed as HostSettings;
  }
  throw new Error(
    `${settingsPath} is not a JSON object; refusing to overwrite existing settings.`,
  );
}

/**
 * Whether a parsed settings object has a command hook with a retired command, under any event.
 * The `retired-hooks-present` doctor check uses it, and it uses the same marker test as {@link stripRetiredBindings}.
 * It accepts `unknown`, so the doctor check can pass parsed JSON without a cast.
 */
export function settingsHasRetiredHooks(settings: unknown): boolean {
  if (typeof settings !== 'object' || settings === null) return false;
  const hooks = (settings as { hooks?: unknown }).hooks;
  if (typeof hooks !== 'object' || hooks === null) return false;
  for (const groups of Object.values(hooks as Record<string, unknown>)) {
    if (!Array.isArray(groups)) continue;
    for (const group of groups as HookGroup[]) {
      const inner = group?.hooks;
      if (!Array.isArray(inner)) continue;
      for (const h of inner) {
        if (commandIsRetired(h?.command)) return true;
      }
    }
  }
  return false;
}

/** Writes JSON atomically: it writes `${path}.tmp`, then renames it to `${path}`. */
async function atomicWriteJson(
  deps: WriterDeps,
  path: string,
  data: unknown,
): Promise<void> {
  const tmp = `${path}.tmp`;
  await deps.fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await publishTempFile(tmp, path, { rename: (from, to) => deps.fs.rename(from, to) });
}

/**
 * Returns a copy of the settings without the command hooks that carry a retired command. The input does not change.
 * A group that the removal empties is dropped, and an event that the removal leaves with no groups is dropped.
 * An event that was an empty array already keeps its key. Values that are not groups stay unchanged.
 * The `removed` flag lets the caller skip the write when nothing matched.
 */
function stripRetiredBindings(settings: HostSettings): { next: HostSettings; removed: boolean } {
  const hooks = settings.hooks;
  if (typeof hooks !== 'object' || hooks === null) return { next: settings, removed: false };

  let removed = false;
  const nextHooks: Record<string, unknown> = {};
  for (const [event, groups] of Object.entries(hooks as Record<string, unknown>)) {
    if (!Array.isArray(groups)) {
      nextHooks[event] = groups;
      continue;
    }
    const nextGroups: HookGroup[] = [];
    for (const group of groups as HookGroup[]) {
      const inner = group?.hooks;
      if (!Array.isArray(inner)) {
        nextGroups.push(group);
        continue;
      }
      const kept = inner.filter((h) => {
        if (commandIsRetired(h?.command)) {
          removed = true;
          return false;
        }
        return true;
      });
      if (kept.length === inner.length) {
        nextGroups.push(group);
      } else if (kept.length > 0) {
        nextGroups.push({ ...group, hooks: kept });
      }
    }
    if (nextGroups.length > 0 || groups.length === 0) {
      nextHooks[event] = nextGroups;
    }
  }

  if (!removed) return { next: settings, removed: false };
  return { next: { ...settings, hooks: nextHooks as HostSettings['hooks'] }, removed: true };
}

/** Removes owned hook commands from user and workspace settings. */
export async function removeRetiredHooks(_step: PlanStep, ctx: ApplyCtx): Promise<void> {
  const deps = ctx.writerDeps;
  for (const settingsPath of legacyHookSettingsPaths(deps.home(), ctx.repoRoot)) {
    const settings = await readSettings(deps, settingsPath);
    const { next, removed } = stripRetiredBindings(settings);
    if (removed) await atomicWriteJson(deps, settingsPath, next);
  }
}
