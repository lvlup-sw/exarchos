/**
 * Every consumer that answers from a projection folds its own view to the durable tail first.
 * So each consumer answers from the tail, and a durable `projection.degraded` row cannot block it.
 * `CONSUMERS` lists the surfaces that a change to `src/projections/fold-at-tail.ts` must keep covered.
 *
 * No test mocks a reader. To inject a stale fold, a test warms the `workflow-state` fold with `foldToTail` on a real `EventStore`.
 * Then it rewinds the high-water mark of that fold with `materializer.loadState`.
 * `publishProjectionFreshness` writes the durable row from the comparison of the live cursor with the tail.
 */

import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as nodePath from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DispatchContext } from '../../../src/dispatch/core/dispatch.js';
import type { ToolResult } from '../../../src/format.js';
import { EventStore } from '../../../src/events/store.js';
import { handleView } from '../../../src/projections/views/composite.js';
import { foldToTail } from '../../../src/projections/fold-at-tail.js';
import { handleWorkflow } from '../../../src/workflow/composite.js';
import { getOrCreateMaterializer, resetMaterializerCache } from '../../../src/projections/views/tools.js';
import { rmrfAsync } from '../../../tools/test-helpers/temp-dir.js';
import { seedPatch, seedTransition, seedWorkflowStart } from '../../helpers/seed-workflow.js';
import {
  assessProjectionFreshness,
  publishProjectionFreshness,
  readProjectionDegradedState,
} from '../../../src/projections/freshness.js';
import {
  isProjectionDegradedResult,
  isSameCall,
  PROJECTION_DEGRADED_ERROR_CODE,
} from '../../../src/projections/degraded-result.js';

const STREAM = 'dr4-consumers-feature';

/** The fold `workflow get` and the workflow-shaped verbs read. */
const JUDGED_VIEW = 'workflow-state';

let stateDir: string;
let store: EventStore;
let ctx: DispatchContext;

beforeEach(async () => {
  resetMaterializerCache();
  stateDir = await mkdtemp(nodePath.join(tmpdir(), 'dr4-consumers-'));
  store = new EventStore(stateDir);
  await store.initialize();
  ctx = { stateDir, eventStore: store, enableTelemetry: false };
});

afterEach(async () => {
  store.close();
  await rmrfAsync(stateDir);
  resetMaterializerCache();
});

/** Seed a workflow stream with the start row of the retired init, then real activity. */
async function seedWorkflow(): Promise<void> {
  await seedWorkflowStart(store, STREAM, { workflowType: 'feature', stateDir });
  for (let i = 0; i < 3; i++) {
    await store.append(STREAM, { type: 'state.patched', data: { fields: [], patch: {} } });
  }
}

/**
 * Injects a stale fold. It warms the `workflow-state` fold to the tail.
 * Then it sets the high-water mark of that fold to `cursor`, short of the durable tail.
 */
async function injectStaleFold(cursor: number): Promise<void> {
  const materializer = getOrCreateMaterializer(stateDir);
  await foldToTail(store, materializer, STREAM, JUDGED_VIEW);
  const state = materializer.getState(STREAM, JUDGED_VIEW);
  expect(state, 'fault injection needs a real materialized fold').toBeDefined();
  if (state) materializer.loadState(STREAM, JUDGED_VIEW, state.view, cursor);
}

/** Publish the durable row from the REAL live cursor/tail disagreement. */
async function publishLiveDegradation(): Promise<void> {
  const materializer = getOrCreateMaterializer(stateDir);
  const freshness = assessProjectionFreshness({
    eventTail: await store.tailSequence(STREAM),
    projectionCursor: materializer.getState(STREAM, JUDGED_VIEW)?.highWaterMark ?? 0,
    viewName: JUDGED_VIEW,
  });
  expect(freshness.degraded, 'fault injection must produce a real disagreement').toBe(true);
  await publishProjectionFreshness(store, STREAM, freshness);
  expect(await readProjectionDegradedState(store, STREAM)).toBeDefined();
}

function errorCode(result: ToolResult): string | undefined {
  return result.error?.code;
}

/**
 * `CONSUMERS` lists the composite actions that read one stored workflow. The workflow views are retired, so `inspect` is the one consumer.
 * Each action runs against a stale cursor and a durable degraded row.
 * A readiness verdict can be negative, but the action must not withhold it with `PROJECTION_DEGRADED`.
 */
describe('#1855 — every readiness and workflow consumer answers', () => {
  const CONSUMERS: ReadonlyArray<{
    readonly label: string;
    readonly run: () => Promise<ToolResult>;
  }> = [
    {
      label: 'remit_view inspect',
      run: () => handleView({ action: 'inspect', featureId: STREAM }, ctx),
    },
  ];

  for (const { label, run } of CONSUMERS) {
    it(`Consumer_StaleFoldAndDurableMarker_IsNotWedged [${label}]`, async () => {
      await seedWorkflow();
      await injectStaleFold(1);
      await publishLiveDegradation();

      const result = await run();

      expect(
        errorCode(result),
        `${label} refused a read it could have folded: ${JSON.stringify(result.error)}`,
      ).not.toBe(PROJECTION_DEGRADED_ERROR_CODE);
      expect(errorCode(result), `${label} refused before its readiness read`).not.toBe('VERIFIER_NOT_PROVISIONED');
      expect(isProjectionDegradedResult(result)).toBe(false);
    });
  }

  /**
   * A fold rewound to sequence 1 did not see the transition to `plan-review`.
   * So an answer with that phase came from the durable tail and not from the stale fold.
   */
  it('Consumer_RewoundFold_AnswersFromTheTail', async () => {
    await seedWorkflow();
    await seedPatch(store, STREAM, { artifacts: { plan: 'a plan the transition guard accepts' } });
    await seedTransition(store, STREAM, 'ideate', 'plan-review');

    await injectStaleFold(1);

    const result = await handleView({ action: 'inspect', featureId: STREAM }, ctx);
    expect(result.success, JSON.stringify(result.error)).toBe(true);
    const data = result.data as { state?: { phase?: string } } | undefined;
    expect(
      data?.state?.phase,
      'the answer came from the rewound fold, not from the durable tail',
    ).toBe('plan-review');
  });
});

describe('#1855 — the reserved code still separates its neighbours', () => {
  /** The store answers truly that a stream has no events. So `inspect` must not report `PROJECTION_DEGRADED` for that stream. */
  it('DegradedResult_IsNotConfusableWithNoData', async () => {
    const empty = await handleView({ action: 'inspect', featureId: 'never-written' }, ctx);
    expect(errorCode(empty)).not.toBe(PROJECTION_DEGRADED_ERROR_CODE);
    expect(isProjectionDegradedResult(empty)).toBe(false);
  });

  /** An unknown action on a stream with a degraded row still reports `UNKNOWN_ACTION`, not a projection error. */
  it('DegradedResult_IsNotConfusableWithGenuineFailure', async () => {
    await seedWorkflow();
    await injectStaleFold(1);
    await publishLiveDegradation();

    const bogus = await handleWorkflow({ action: 'no_such_action', featureId: STREAM }, ctx);
    expect(bogus.success).toBe(false);
    expect(errorCode(bogus)).toBe('UNKNOWN_ACTION');
    expect(isProjectionDegradedResult(bogus)).toBe(false);
    expect(bogus.error?.projectionDegraded).toBeUndefined();
  });

  /** A remedy that names the failed call makes the caller repeat the same read. `isSameCall` detects that circular remedy. */
  it('SuggestedFix_NeverNamesTheCallThatFailed', () => {
    expect(
      isSameCall(
        { tool: 'remit_view', params: { action: 'export', featureId: STREAM } },
        { tool: 'remit_view', action: 'export' },
      ),
      'a remedy identical to the failing call must be recognised as circular',
    ).toBe(true);
    expect(
      isSameCall(
        { tool: 'remit_view', params: { action: 'export', featureId: STREAM } },
        { tool: 'remit_view', action: 'inspect' },
      ),
    ).toBe(false);
  });
});
