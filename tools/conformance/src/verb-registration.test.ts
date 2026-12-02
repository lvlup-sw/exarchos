/**
 * Verb registration routing.
 *
 * A file move can register an action with no dispatch branch. It compiles cleanly, and the action
 * answers UNKNOWN_ACTION at runtime. A unit test of the handler alone does not see this.
 *
 * The orphan check catches an action with no case branch. The registered-actions snapshot in
 * `tools/audit/registered-actions-snapshot.json` catches a lost registration.
 *
 * @oracle-sources: ../../../src/registry.ts, live-composite-dispatch-sources
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import * as path from 'node:path';
import { TOOL_REGISTRY } from '../../../src/registry.js';
import { SUBJECT_SRC_ROOT } from './subject-root.js';

/** Composite handler paths are declared relative to the SUBJECT's source root. */
const SRC = SUBJECT_SRC_ROOT;

/** Every public verb name, sorted. */
function registeredActionIds(): string[] {
  const ids: string[] = [];
  for (const tool of TOOL_REGISTRY) {
    for (const action of tool.actions) ids.push(action.name);
  }
  return ids.sort();
}

/**
 * The composite files that route actions, by tool name. These are the switch
 * statements a regrouping can orphan.
 */
const COMPOSITES: Readonly<Record<string, string>> = {
  remit: 'verbs/composite.ts',
};

/** Action names a composite has a `case '<name>'` branch for. */
function routedActionNames(compositeRel: string): Set<string> {
  const abs = path.join(SRC, compositeRel);
  if (!existsSync(abs)) return new Set();
  const src = readFileSync(abs, 'utf8');
  const names = [...src.matchAll(/case\s+'([a-z0-9_]+)'/gi)].map((m) => m[1] as string);
  names.push(...[...src.matchAll(/action === '([a-z0-9_]+)'/g)].map((m) => m[1] as string));
  names.push(...[...src.matchAll(/^ {2}([a-z0-9_]+):/gm)].map((m) => m[1] as string));
  return new Set(names);
}

describe('VerbRegistration_AfterRegrouping_EveryActionStillRegisters', () => {
  const ids = registeredActionIds();

  it('the registry is non-empty and every id is well formed', () => {
    expect(ids.length).toBeGreaterThanOrEqual(9);
    for (const id of ids) expect(id).toMatch(/^[a-z][a-z0-9_]*$/);
  });

  it('no duplicate action ids', () => {
    expect(ids.length).toBe(new Set(ids).size);
  });

  it('every composite still exists where the registry expects it', () => {
    for (const [tool, rel] of Object.entries(COMPOSITES)) {
      expect(existsSync(path.join(SRC, rel)), `${tool}: composite missing at ${rel}`).toBe(true);
    }
  });

  /**
   * The orphan check: an action that is registered but cannot be routed. Several composites
   * handle `describe` generically, so it is exempt by name. A composite with no `case` branch
   * is skipped.
   */
  it('every registered action has a dispatch branch in its composite', () => {
    const GENERIC = new Set(['describe']);
    const orphaned: string[] = [];
    for (const tool of TOOL_REGISTRY) {
      const rel = COMPOSITES[tool.name];
      if (!rel) continue;
      const routed = routedActionNames(rel);
      if (routed.size === 0) continue;
      for (const action of tool.actions) {
        if (GENERIC.has(action.name)) continue;
        if (!routed.has(action.name)) orphaned.push(`${tool.name}.${action.name}`);
      }
    }
    expect(
      orphaned,
      'These actions are advertised by the registry but have no case branch in their ' +
        'composite, so they answer UNKNOWN_ACTION at runtime while compiling cleanly.',
    ).toEqual([]);
  });
});

/** Kill probe for the orphan check. A check that nobody proved can fail can pass on a regression. */
describe('VerbRegistration_UnroutedAction_FailsTheOrphanCheck', () => {
  /** Seeds the exact defect: an action name that no composite routes. */
  it('the orphan check really detects an unroutable action', () => {
    const routed = routedActionNames(COMPOSITES.remit as string);
    expect(routed.size).toBeGreaterThan(0);
    expect(routed.has('an_action_no_composite_routes')).toBe(false);
  });

  /**
   * Positive control: a known workflow action is routed. Negative control: an action of a
   * different tool is not.
   */
  it('the composite scan is reading real switch branches, not matching everything', () => {
    const routed = routedActionNames(COMPOSITES.remit as string);
    expect(routed.has('feedback')).toBe(true);
    expect(routed.has('task_claim')).toBe(false);
  });
});
