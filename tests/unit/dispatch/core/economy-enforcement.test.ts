/**
 * Tests for the response-economy seam of dispatch core. They run the real `dispatch()` path with
 * telemetry on, which is the production default. Both facades share that seam, so no test here
 * compares the MCP result with the CLI result.
 *
 * Injected handlers make the over-budget payloads: a stubbed composite handler and registered
 * probe tools. No test mocks the enforcement.
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as fc from 'fast-check';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { z } from 'zod';
import { EventStore } from '../../../../src/events/store.js';
import type { ToolResult } from '../../../../src/format.js';
import { toEnvelope } from '../../../../src/format.js';
import {
  dispatch,
  stubCompositeHandler,
  enforceResponseEconomy,
  ECONOMY_CARRIER_KEYS,
  type DispatchContext,
} from '../../../../src/dispatch/core/dispatch.js';
import {
  registerProbeTool,
  unregisterProbeTool,
  setProbeActionHandler,
} from '../../../helpers/probe-tools/index.js';
import {
  findActionInRegistry,
  getFullRegistry,
  withCappedShape,
  type ActionAnnotations,
  type CompositeTool,
  type EconomyHints,
} from '../../../../src/registry.js';
import { none, type ActionContract } from '../../../../src/registry/action-contract.js';
import { EnvelopeSchema } from '../../../../src/contract/schemas/envelope.js';
import { rmrfAsync } from '../../../../tools/test-helpers/temp-dir.js';

vi.mock('../../../../src/registry.js', async (importOriginal) => {
  const { withProbeTools } = await import('../../../helpers/probe-tools/state.js');
  return withProbeTools(await importOriginal());
});

const READ_ONLY: ActionAnnotations = {
  safety: 'read-only',
  readOnly: true,
  destructive: false,
  idempotent: true,
  openWorld: false,
};

const FIXTURE_CONTRACT: ActionContract = {
  requires: none('economy fixture is a read-only probe'),
  ensures: none('economy fixture has no durable postcondition'),
  needs: none('economy fixture declares no capabilities'),
  touches: {
    frame: 'single-machine',
    resources: none('economy fixture touches no durable resources'),
  },
  executionAuthority: { kind: 'local' },
  replay: { kind: 'safe-repeat' },
  emissions: none('economy fixture emits no events'),
};

/**
 * Registers a probe tool with one action that carries `economy` and returns `handlerResult`. It
 * returns a disposer that unregisters the tool. A probe tool goes through the same dispatch seam
 * as a built-in tool, so the seam resolves the injected `economy` descriptor.
 */
function registerEconomyTool(opts: {
  tool: string;
  action: string;
  economy: EconomyHints;
  handlerResult: unknown;
  schema?: z.ZodObject<z.ZodRawShape>;
}): () => void {
  const actionDef = {
    name: opts.action,
    description: `economy test action ${opts.action}`,
    schema: opts.schema ?? z.object({}),
    phases: new Set<string>(),
    roles: new Set<string>(['any']),
    outputSchema: EnvelopeSchema(z.unknown()),
    economy: opts.economy,
    annotations: READ_ONLY,
    actionContract: FIXTURE_CONTRACT,
  };
  const toolDef: CompositeTool = {
    name: opts.tool,
    description: `economy test tool ${opts.tool}`,
    actions: [actionDef],
  };
  registerProbeTool(toolDef);
  setProbeActionHandler(opts.tool, opts.action, async () => opts.handlerResult);
  return () => unregisterProbeTool(opts.tool);
}

/** A payload large enough to blow any small (< a few hundred token) budget. */
function bigArray(entries = 60): Array<Record<string, string>> {
  return Array.from({ length: entries }, (_, i) => ({
    id: `entry-${i}`,
    label: `worktree-lifecycle-entry-number-${i}`,
    detail: `some-reasonably-long-detail-string-for-entry-${i}-to-inflate-bytes`,
  }));
}

/**
 * The `dispatchEconomy_*` tests go through `dispatch()`. The `enforceResponseEconomy_*` tests call
 * the pure guard directly, so a regression shows there first.
 */
describe('response-economy enforcement (DR-1, Task 003)', () => {
  let tmpDir: string;
  let eventStore: EventStore;
  let ctx: DispatchContext;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'economy-enforce-'));
    eventStore = new EventStore(tmpDir);
    await eventStore.initialize();
    ctx = { stateDir: tmpDir, eventStore, enableTelemetry: true };
  });

  afterEach(async () => {
    await rmrfAsync(tmpDir);
  });

  /**
   * For an over-budget response of an action with a summarizer, the summarizer output replaces
   * `data`. The seam stamps `_meta.truncated` and not `_meta.economyDegraded`, because a cap is not
   * a fail-open.
   */
  it('dispatchEconomy_OverBudgetResponse_AppliesSummarizerAndStampsTruncated', async () => {
    const summary = { kind: 'summary' as const, note: 'rolled-up' };
    const dispose = registerEconomyTool({
      tool: 'econ_summarizer_tool',
      action: 'list',
      economy: {
        budgetTokens: 100,
        summarize: (data: unknown) => ({
          ...summary,
          total: Array.isArray(data) ? data.length : 0,
        }),
      },
      handlerResult: {
        success: true,
        data: bigArray(),
      } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_summarizer_tool', { action: 'list' }, ctx);

      expect(result.success).toBe(true);
      expect(result.data).toMatchObject({ kind: 'summary', note: 'rolled-up', total: 60 });
      expect((result._meta as { truncated?: unknown }).truncated).toBe(true);
      expect((result._meta as { economyDegraded?: unknown }).economyDegraded).toBeUndefined();
    } finally {
      dispose();
    }
  });

  /**
   * A budget of 0 is not positive, so the seam cannot apply it. The seam fails open: it returns
   * the uncapped payload with `_meta.economyDegraded` and no error.
   */
  it('dispatchEconomy_BudgetUnresolvable_FailsOpenWithDegradedMarker', async () => {
    const payload = bigArray();
    const dispose = registerEconomyTool({
      tool: 'econ_badbudget_tool',
      action: 'list',
      economy: { budgetTokens: 0 },
      handlerResult: { success: true, data: payload } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_badbudget_tool', { action: 'list' }, ctx);

      expect(result.success).toBe(true);
      expect((result._meta as { economyDegraded?: unknown }).economyDegraded).toBe(true);
      expect((result._meta as { truncated?: unknown }).truncated).toBeUndefined();
      expect(result.data).toEqual(payload);
    } finally {
      dispose();
    }
  });

  /** A declared summarizer that throws must fail open and must not cause an error result. */
  it('dispatchEconomy_SummarizerThrows_ReturnsUncappedWithDegradedMarker', async () => {
    const payload = bigArray();
    const dispose = registerEconomyTool({
      tool: 'econ_throwing_tool',
      action: 'list',
      economy: {
        budgetTokens: 50,
        summarize: () => {
          throw new Error('summarizer boom');
        },
      },
      handlerResult: { success: true, data: payload } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_throwing_tool', { action: 'list' }, ctx);

      expect(result.success).toBe(true);
      expect((result._meta as { economyDegraded?: unknown }).economyDegraded).toBe(true);
      expect((result._meta as { truncated?: unknown }).truncated).toBeUndefined();
      expect(result.data).toEqual(payload);
    } finally {
      dispose();
    }
  });

  /**
   * The property checks data fidelity and not only shape. For an over-budget list, `firstPage`
   * equals the first rows of the input, and `counts.total` is the true length. The carrier fields
   * `success`, `_meta` and `_perf` stay. Twelve small records are already more
   * than the 20-token budget.
   */
  it('dispatchEconomy_CappedListResponse_FirstPageIsFaithfulPrefix', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.record({ k: fc.string({ minLength: 1 }), n: fc.integer() }), {
          minLength: 12,
          maxLength: 40,
        }),
        async (items) => {
          const dispose = registerEconomyTool({
            tool: 'econ_property_tool',
            action: 'list',
            economy: { budgetTokens: 20 },
            handlerResult: { success: true, data: items } satisfies ToolResult,
          });
          try {
            const result = await dispatch('econ_property_tool', { action: 'list' }, ctx);

            expect(result.success).toBe(true);
            expect((result._meta as { truncated?: unknown }).truncated).toBe(true);
            expect(typeof result._perf?.tokens).toBe('number');

            const data = result.data as {
              summary: string;
              counts: { total: number; shown: number };
              firstPage: unknown[];
            };
            expect(data.firstPage.length).toBe(Math.min(items.length, 10));
            expect(data.firstPage).toEqual(items.slice(0, data.firstPage.length));
            expect(data.counts.total).toBe(items.length);
            expect(data.counts.shown).toBe(data.firstPage.length);
          } finally {
            dispose();
          }
        },
      ),
      { numRuns: 25 },
    );
  });

  /**
   * An over-budget object whose arrays are incidental must fail open. The `exarchos_workflow`
   * results of rehydrate, get and transition have that shape. The seam keeps the full payload and
   * stamps `_meta.economyDegraded`. It must not replace the payload with the first page of
   * `taskProgress`, because that loses `workflowState` and `phasePlaybook`.
   */
  it('dispatchEconomy_OverBudgetObjectPayload_FailsOpenPreservingAllFields', async () => {
    const payload = {
      workflowState: { featureId: 'x'.repeat(400), phase: 'review' },
      phasePlaybook: { skill: 'review', guidance: 'y'.repeat(400) },
      taskProgress: [
        { id: '1', status: 'complete' },
        { id: '2', status: 'pending' },
      ],
    };
    const dispose = registerEconomyTool({
      tool: 'econ_object_tool',
      action: 'rehydrate',
      economy: { budgetTokens: 20 },
      handlerResult: { success: true, data: payload } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_object_tool', { action: 'rehydrate' }, ctx);

      expect(result.success).toBe(true);
      expect((result._meta as { economyDegraded?: unknown }).economyDegraded).toBe(true);
      expect((result._meta as { truncated?: unknown }).truncated).toBeUndefined();
      expect(result.data).toEqual(payload);
    } finally {
      dispose();
    }
  });

  /**
   * The dominance rule must not fail open for an inventory. When the largest array holds most of
   * the payload, as in `{ worktrees: [...] }`, the object is list-dominant and the seam caps it.
   */
  it('dispatchEconomy_ObjectWrappedInventory_StillCaps', async () => {
    const dispose = registerEconomyTool({
      tool: 'econ_inventory_tool',
      action: 'list',
      economy: { budgetTokens: 100 },
      handlerResult: { success: true, data: { worktrees: bigArray(200) } } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_inventory_tool', { action: 'list' }, ctx);

      expect(result.success).toBe(true);
      expect((result._meta as { truncated?: unknown }).truncated).toBe(true);
      expect((result._meta as { economyDegraded?: unknown }).economyDegraded).toBeUndefined();
      const data = result.data as { counts: { total: number }; firstPage: unknown[] };
      expect(data.counts.total).toBe(200);
      expect(data.firstPage.length).toBe(10);
    } finally {
      dispose();
    }
  });

  /**
   * The budget belongs to the dispatch contract and not to telemetry. With telemetry off, the seam
   * still caps an over-budget list, and it still stamps the fail-open marker on an over-budget
   * object.
   */
  it('dispatchEconomy_TelemetryDisabled_StillEnforcesBudget', async () => {
    const offCtx: DispatchContext = { stateDir: tmpDir, eventStore, enableTelemetry: false };

    const disposeList = registerEconomyTool({
      tool: 'econ_teloff_list',
      action: 'list',
      economy: { budgetTokens: 20 },
      handlerResult: { success: true, data: bigArray() } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_teloff_list', { action: 'list' }, offCtx);
      expect(result.success).toBe(true);
      expect((result._meta as { truncated?: unknown }).truncated).toBe(true);
      expect(Array.isArray((result.data as { firstPage?: unknown }).firstPage)).toBe(true);
    } finally {
      disposeList();
    }

    const disposeObj = registerEconomyTool({
      tool: 'econ_teloff_obj',
      action: 'get',
      economy: { budgetTokens: 20 },
      handlerResult: {
        success: true,
        data: { big: 'z'.repeat(600), taskProgress: [{ id: '1' }] },
      } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_teloff_obj', { action: 'get' }, offCtx);
      expect(result.success).toBe(true);
      expect((result._meta as { economyDegraded?: unknown }).economyDegraded).toBe(true);
      expect(result.data).toEqual({ big: 'z'.repeat(600), taskProgress: [{ id: '1' }] });
    } finally {
      disposeObj();
    }
  });

  /** Without narrowing keys, the capped summary names no flag. */
  it('dispatchEconomy_WithoutNarrowingKeys_SummaryMentionsNoFlag', async () => {
    const dispose = registerEconomyTool({
      tool: 'econ_nolimit_tool',
      action: 'list',
      economy: { budgetTokens: 20 },
      handlerResult: { success: true, data: bigArray() } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_nolimit_tool', { action: 'list' }, ctx);
      expect(result.data).toMatchObject({
        summary: expect.stringMatching(/showing a counts summary and the first 10 of 60 item\(s\)\.$/),
      });
    } finally {
      dispose();
    }
  });

  /** A fields filter reads less detail without paging. */
  it('dispatchEconomy_FieldsParam_SummaryNamesOnlyFields', async () => {
    const dispose = registerEconomyTool({
      tool: 'econ_fields_tool',
      action: 'get',
      schema: z.object({ fields: z.array(z.string()).optional() }),
      economy: { budgetTokens: 20 },
      handlerResult: { success: true, data: bigArray() } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_fields_tool', { action: 'get' }, ctx);
      const summary = (result.data as { summary?: string }).summary ?? '';
      expect(summary.endsWith(' item(s). Narrow with fields to read less detail.')).toBe(true);
      expect(summary).not.toContain('limit');
      expect(summary).not.toContain('offset');
    } finally {
      dispose();
    }
  });

  /** A limit reads less detail without paging. */
  it('dispatchEconomy_LimitParam_SummaryNamesOnlyLimit', async () => {
    const dispose = registerEconomyTool({
      tool: 'econ_limit_tool',
      action: 'list',
      schema: z.object({ limit: z.number().int().positive().optional() }),
      economy: { budgetTokens: 20 },
      handlerResult: { success: true, data: bigArray() } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_limit_tool', { action: 'list' }, ctx);
      const summary = (result.data as { summary?: string }).summary ?? '';
      expect(summary.endsWith(' item(s). Narrow with limit to read less detail.')).toBe(true);
      expect(summary).not.toContain('offset');
    } finally {
      dispose();
    }
  });

  /** Only offset pages when it is the sole narrowing key. */
  it('dispatchEconomy_OffsetParam_SummaryOffersPagingByOffsetOnly', async () => {
    const dispose = registerEconomyTool({
      tool: 'econ_offset_only_tool',
      action: 'list',
      schema: z.object({ offset: z.number().int().nonnegative().optional() }),
      economy: { budgetTokens: 20 },
      handlerResult: { success: true, data: bigArray() } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_offset_only_tool', { action: 'list' }, ctx);
      const summary = (result.data as { summary?: string }).summary ?? '';
      expect(summary.endsWith(' item(s). Narrow with offset to page the detail.')).toBe(true);
    } finally {
      dispose();
    }
  });

  /** With offset and other narrowing keys, the summary lists each key and offers paging. */
  it('dispatchEconomy_LimitOffsetAndFields_NamesEachKeyAndPages', async () => {
    const dispose = registerEconomyTool({
      tool: 'econ_full_window_tool',
      action: 'list',
      schema: z.object({
        limit: z.number().int().positive().optional(),
        offset: z.number().int().nonnegative().optional(),
        fields: z.array(z.string()).optional(),
      }),
      economy: { budgetTokens: 20 },
      handlerResult: { success: true, data: bigArray() } satisfies ToolResult,
    });
    try {
      const result = await dispatch('econ_full_window_tool', { action: 'list' }, ctx);
      const summary = (result.data as { summary?: string }).summary ?? '';
      expect(summary.endsWith(' item(s). Narrow with limit / offset / fields to page the detail.')).toBe(true);
    } finally {
      dispose();
    }
  });


  /** A summary that cannot page declares where a caller can read the omitted detail. */
  it('ResponseEconomy_EachWindowlessActionWithASummarizer_DeclaresItsDetailRead', () => {
    const summarized: string[] = [];
    for (const tool of getFullRegistry()) {
      for (const action of tool.actions) {
        const keys = Object.keys(action.schema.shape);
        if (keys.includes('limit') || keys.includes('offset') || action.economy?.summarize === undefined) continue;
        const id = [tool.name, action.name].join('.');
        summarized.push(id);
        expect(action.economy.detailRead?.trim(), id).toBeTruthy();
      }
    }
    expect(summarized).toEqual(expect.arrayContaining(['exarchos_orchestrate.prepare', 'exarchos_orchestrate.settle']));
  });

  /**
   * A capped response of a typed-output action must pass its registered `outputSchema`, which is
   * the contract that the MCP facade enforces. The `inspect` read registers
   * `withCappedShape(InspectOutputSchema)`. The stub returns 200 recent events, which is more than the
   * default budget of 2,000 tokens.
   */
  it('dispatchEconomy_CappedTypedOutputSchemaAction_ConformsToRegisteredSchema', async () => {
    const restore = stubCompositeHandler('exarchos_view', async () => ({
      success: true,
      data: { featureId: 'capped-feature', workflowExists: true, recentEvents: bigArray(200), eventCount: 200 },
    }));
    try {
      const result = await dispatch('exarchos_view', { action: 'inspect', featureId: 'capped-feature' }, ctx);

      expect(result.success).toBe(true);
      expect((result._meta as { truncated?: unknown }).truncated).toBe(true);
      const data = result.data as { summary?: unknown; counts?: unknown; firstPage?: unknown };
      expect(typeof data.summary).toBe('string');
      expect(Array.isArray(data.firstPage)).toBe(true);

      const action = findActionInRegistry('exarchos_view', 'inspect');
      expect(action).toBeDefined();
      const envelope = toEnvelope(result);
      const parsed = action!.outputSchema.safeParse(envelope);
      expect(parsed.success).toBe(true);
    } finally {
      restore();
    }
  });

  /** A failure carries no `data` to cap, even when the call names a real action. */
  it('enforceResponseEconomy_FailureEnvelope_ReturnedUntouched', () => {
    const failure: ToolResult = {
      success: false,
      error: { code: 'SOME_ERROR', message: 'nope' },
    };
    const out = enforceResponseEconomy(failure, 'exarchos_view', 'inspect');
    expect(out).toBe(failure);
  });

  it('enforceResponseEconomy_UnknownAction_NoContract_ReturnedUntouched', () => {
    const ok: ToolResult = { success: true, data: bigArray() };
    const out = enforceResponseEconomy(ok, 'exarchos_view', 'no_such_action');
    expect(out).toBe(ok);
  });

  /** `data` is the only field that the guard can replace, so it is not a carrier key. */
  it('enforceResponseEconomy_CarrierKeySet_ExcludesData', () => {
    expect(ECONOMY_CARRIER_KEYS.has('data')).toBe(false);
    for (const key of ['success', '_meta', '_perf']) {
      expect(ECONOMY_CARRIER_KEYS.has(key)).toBe(true);
    }
  });

  /** The registered contract of a typed-output action must accept the capped fallback shape. */
  it('withCappedShape_typedOutput_acceptsGenericCappedFallback', () => {
    const typed = EnvelopeSchema(z.object({ worktrees: z.array(z.unknown()) }));
    const capped = withCappedShape(typed);
    const cappedEnvelope = {
      success: true,
      data: { summary: 'over budget', counts: { total: 5, shown: 2 }, firstPage: [{}, {}] },
      _meta: {},
      _perf: { ms: 1, bytes: 2, tokens: 1 },
    };
    expect(capped.safeParse(cappedEnvelope).success).toBe(true);
  });
});
