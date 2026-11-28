/**
 * Which host-owned actions run their handler, and which return an obligation.
 *
 * `executionAuthority: { kind: 'host' }` says that the host owes something. It does not say that
 * the dispatch skips the handler. An agent-spawn action discharges the obligation with the
 * handler output. A blocking obligation stops the dispatch before the handler runs.
 *
 * No registered action declares host authority now, so the suite registers one probe action of
 * each kind and drives both. A sample that holds only blocking obligations cannot show the difference.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { z } from 'zod';
import { dispatch, type DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { deriveLocalOperatorIdentity } from '../../src/dispatch/caller-identity.js';
import { TELEMETRY_STREAM } from '../../src/dispatch/core/infra-streams.js';
import { EventStore } from '../../src/events/store.js';
import { buildDefaultProcessResolver } from '../../src/workflow/capabilities/resolver.js';
import { getFullRegistry } from '../../src/registry.js';
import {
  declared,
  isBlockingHostObligation,
  none,
  normalizeActionContract,
  withActionContract,
  type ActionContract,
  type HostObligation,
} from '../../src/registry/action-contract.js';
import { READ_ONLY_LOCAL } from '../../src/registry/annotations.js';
import { unregisteredActionOutputSchema } from '../../src/output-schema-declaration.js';
import { clearProbeTools, registerProbeTool, setProbeActionHandler } from '../helpers/probe-tools/index.js';
import { rmrfAsync } from '../../tools/test-helpers/temp-dir.js';

vi.mock('../../src/registry.js', async (importOriginal) => {
  const { withProbeTools } = await import('../helpers/probe-tools/state.js');
  return withProbeTools(await importOriginal());
});

/** The probe tool that holds one host-owned action of each kind. */
const PROBE_TOOL = 'exarchos_host_probe';

/** The contract of a host-owned probe action with the obligation `obligation`. */
function hostContract(obligation: HostObligation): ActionContract {
  return {
    requires: none('host probe has no admission obligations'),
    ensures: none('host probe has no durable postcondition'),
    needs: obligation === 'agent-spawn' ? declared('subagent:spawn') : none('host probe declares no capabilities'),
    touches: { frame: 'single-machine', resources: none('host probe touches no durable resources') },
    executionAuthority: { kind: 'host', obligation },
    replay: { kind: 'safe-repeat' },
    emissions: none('host probe emits no catalog events'),
  };
}

/** The handler calls of each probe action in the current case. */
const handlerCalls = new Map<string, number>();

/** Registers the probe tool with an agent-spawn action and a human-approval action. Each handler counts its calls. */
function registerHostProbes(): void {
  const actions = (['agent-spawn', 'human-approval'] as const).map((obligation) =>
    withActionContract(
      {
        name: obligation,
        description: `Host-owned probe action with the ${obligation} obligation`,
        schema: z.object({ featureId: z.string().min(1) }).passthrough(),
        phases: new Set<string>(),
        roles: new Set<string>(['any']),
        annotations: READ_ONLY_LOCAL,
        outputSchema: unregisteredActionOutputSchema(),
      },
      hostContract(obligation),
    ));
  registerProbeTool({ name: PROBE_TOOL, description: 'Host obligation probe', actions });
  for (const action of actions) {
    setProbeActionHandler(PROBE_TOOL, action.name, async () => {
      handlerCalls.set(action.name, (handlerCalls.get(action.name) ?? 0) + 1);
      return { success: true, data: { ran: true } };
    });
  }
}

interface HostAction {
  readonly action: string;
  readonly obligation: string;
  readonly blocking: boolean;
}

/** Every host-owned action of the probe tool, read from the contracts. */
function hostOwnedActions(): readonly HostAction[] {
  const rows: HostAction[] = [];
  for (const tool of getFullRegistry()) {
    if (tool.name !== PROBE_TOOL) continue;
    for (const action of tool.actions) {
      if (!('actionContract' in action)) continue;
      let contract;
      try {
        contract = normalizeActionContract(Reflect.get(action, 'actionContract'));
      } catch {
        continue;
      }
      const authority = contract.executionAuthority;
      if (authority.kind !== 'host') continue;
      rows.push({
        action: action.name,
        obligation: authority.obligation,
        blocking: isBlockingHostObligation(authority.obligation),
      });
    }
  }
  return rows;
}

/** The args that each probe action needs to get past schema validation. */
const ARGS: Record<string, unknown> = { featureId: 'feat-host-obligation' };

describe('host-owned actions — execute vs return the obligation', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'host-obligation-'));
    handlerCalls.clear();
    registerHostProbes();
  });

  afterEach(async () => {
    clearProbeTools();
    await rmrfAsync(tmpDir);
  });

  function ctx(): DispatchContext {
    return {
      stateDir: tmpDir,
      enableTelemetry: false,
      callerIdentity: deriveLocalOperatorIdentity(tmpDir),
      capabilityResolver: buildDefaultProcessResolver(),
    } as DispatchContext;
  }

  /** The denominator. A population with no host authority makes each test below vacuous. */
  it('HostObligations_Population_IsNonEmptyAndCarriesBothKinds', () => {
    const rows = hostOwnedActions();

    expect(rows.length).toBe(2);
    expect(rows.filter((r) => r.blocking).length).toBeGreaterThan(0);
    expect(rows.filter((r) => !r.blocking).length).toBeGreaterThan(0);
  });

  it('HostObligations_AgentSpawn_RunsTheHandler', async () => {
    const rows = hostOwnedActions().filter((r) => !r.blocking);
    expect(rows.length).toBeGreaterThan(0);

    for (const row of rows) {
      const result = await dispatch(
        PROBE_TOOL,
        { action: row.action, ...ARGS },
        ctx(),
      );
      expect(
        handlerCalls.get(row.action) ?? 0,
        `${row.action} (${row.obligation}) must reach its handler — its obligation is ` +
          'discharged using what the handler returns',
      ).toBe(1);
      expect(result.data).not.toEqual({ obligation: row.obligation });
    }
  });

  it('HostObligations_Blocking_ReturnTheObligationWithoutExecuting', async () => {
    const rows = hostOwnedActions().filter((r) => r.blocking);
    expect(rows.length).toBeGreaterThan(0);

    for (const row of rows) {
      const result = await dispatch(
        PROBE_TOOL,
        { action: row.action, ...ARGS },
        ctx(),
      );
      expect(result.success, result.error?.message).toBe(true);
      expect(result.data).toEqual({ obligation: row.obligation });
      expect(
        handlerCalls.get(row.action) ?? 0,
        `${row.action} (${row.obligation}) must not run — the host owes this before ` +
          'the handler could do anything useful',
      ).toBe(0);
    }
  });

  /**
   * The twin of the cases above in the shipped composition, which has an event store and telemetry
   * on. The context of the cases above has no event store. With telemetry on, each call there that
   * reaches its handler fails with `INTERNAL_ERROR`. Here an agent-spawn action runs its handler
   * once, and the wrapper records the call. A blocking action returns its obligation before the
   * wrapper, so it runs nothing and records nothing.
   */
  it('HostObligations_UnderTheShippedTelemetryDefault_RunOrReturnTheObligationAsBefore', async () => {
    const eventStore = new EventStore(tmpDir);
    await eventStore.initialize();
    const shipped: DispatchContext = { ...ctx(), eventStore, enableTelemetry: true };
    const rows = hostOwnedActions();
    expect(rows.filter((r) => r.blocking).length).toBeGreaterThan(0);
    expect(rows.filter((r) => !r.blocking).length).toBeGreaterThan(0);

    try {
      for (const row of rows) {
        const before = (await eventStore.query(TELEMETRY_STREAM)).length;
        const result = await dispatch(
          PROBE_TOOL,
          { action: row.action, ...ARGS },
          shipped,
        );
        const recorded = (await eventStore.query(TELEMETRY_STREAM)).slice(before).map((event) => event.type);

        expect(result.success, `${row.action}: ${result.error?.message}`).toBe(true);
        if (row.blocking) {
          expect(result.data).toEqual({ obligation: row.obligation });
          expect(handlerCalls.get(row.action) ?? 0, `${row.action} (${row.obligation}) must not run`).toBe(0);
          expect(recorded).toEqual([]);
        } else {
          expect(result.data).toEqual({ ran: true });
          expect(handlerCalls.get(row.action) ?? 0, `${row.action} (${row.obligation}) must reach its handler`).toBe(1);
          expect(recorded).toEqual(['tool.invoked', 'tool.completed']);
        }
      }
    } finally {
      eventStore.close();
    }
  });
});
