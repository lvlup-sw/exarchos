// The view verbs in the Remit router and registry must agree.

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DispatchContext } from '../../../../src/dispatch/core/dispatch.js';
import { EventStore } from '../../../../src/events/store.js';
import { TOOL_REGISTRY } from '../../../../src/registry.js';
import { handleOrchestrate } from '../../../../src/verbs/composite.js';
import { rmrf } from '../../../../tools/test-helpers/temp-dir.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

function collectDispatchedActionNames(): string[] {
  const source = readFileSync(resolve(__dirname, '../../../../src/verbs/composite.ts'), 'utf8');
  const branches = [...source.matchAll(/if \(action === '(inspect|export)'\)/g)];
  return branches.map((match) => match[1]!).sort();
}

/**
 * Returns the sorted verb names registered on `remit`.
 * `handleOrchestrate` routes `inspect` and `export`. The other verbs use the verb router.
 */
function collectRegisteredViewActionNames(): string[] {
  const view = TOOL_REGISTRY.find((t) => t.name === 'remit');
  if (!view) {
    throw new Error(
      'collectRegisteredViewActionNames: remit composite not found in TOOL_REGISTRY',
    );
  }
  return view.actions
    .map((a) => a.name)
    .sort();
}

/**
 * The routed set must equal the registered set, apart from `describe`.
 * A registered action with no `case` arm can pass its unit tests, which call the handler directly.
 * At runtime, that action returns `UNKNOWN_ACTION`.
 */
describe('RemitView — registry↔dispatch EQUALITY guard (DR-4/DR-7, view DOA fence)', () => {
  /**
   * Both sets must be non-empty and must hold `inspect` and `export`, because two empty sets are equal.
   * The test then checks each direction separately, so the failure message names the action and the missing side.
   */
  it('ViewActions_MatchCompositeHandlers_InSync', () => {
    const routed = collectDispatchedActionNames();
    const registered = collectRegisteredViewActionNames();

    expect(routed.length).toBeGreaterThan(0);
    expect(registered.length).toBeGreaterThan(0);
    for (const name of ['inspect', 'export']) {
      expect(routed, `handleOrchestrate must route '${name}'`).toContain(name);
      expect(
        registered,
        `the registry must register '${name}'`,
      ).toContain(name);
    }

    expect(routed).toEqual(['export', 'inspect']);
    const routedNotRegistered = routed.filter((n) => !registered.includes(n));
    expect(
      routedNotRegistered,
      `View action(s) routed by handleOrchestrate but NOT registered on remit ` +
        `(Zod validation skipped + invisible to describe): ` +
        `[${routedNotRegistered.join(', ')}]. ` +
        `Add it to the remit verb registry.`,
    ).toEqual([]);
  });
});

describe('RemitViewDescribe — registry-vs-dispatch parity (T1, #1446 residue)', () => {
  let tempStateDir: string;

  beforeEach(() => {
    tempStateDir = mkdtempSync(join(tmpdir(), 'remit-describe-coverage-'));
  });

  afterEach(() => {
    rmrf(tempStateDir);
  });

  /**
   * The dispatched set must hold `inspect` and `export`, so an empty parse cannot pass. The retired workflow views must be absent.
   * `describe` returns `UNKNOWN_ACTION` for the first unregistered name, so one missing registration fails the call.
   * The last loop is a superset check: the `describe` response must hold a key for each dispatched name.
   */
  it('RemitViewDescribe_ListsEveryDispatchedAction', async () => {
    const dispatched = collectDispatchedActionNames();

    expect(dispatched.length).toBeGreaterThan(0);
    expect(dispatched).toContain('inspect');
    expect(dispatched).toContain('export');
    expect(dispatched).not.toContain('delegation_timeline');
    expect(dispatched).not.toContain('session_provenance');

    const ctx: DispatchContext = {
      stateDir: tempStateDir,
      eventStore: new EventStore(tempStateDir),
      enableTelemetry: false,
    };

    const result = await handleOrchestrate(
      { action: 'describe', actions: dispatched },
      ctx,
    );

    expect(
      result.success,
      `describe(actions=[${dispatched.join(',')}]) must succeed; ` +
        `got error: ${JSON.stringify(result.error ?? {})}`,
    ).toBe(true);

    const data = result.data as Record<string, unknown>;
    const describedNames = Object.keys(data);

    for (const name of dispatched) {
      expect(
        describedNames,
        `Registry is missing dispatched view action '${name}'. ` +
          `Add it to TOOL_REGISTRY.viewActions in src/registry.ts.`,
      ).toContain(name);
    }
  });
});
