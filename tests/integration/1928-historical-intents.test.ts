// @oracle-sources: persisted SQLite operation membership and original content-addressed run bytes, the frozen S7 request digest recipe, and the closed retired-action table
/**
 * Prove that the captured S7 writer custody stays readable as data after execute_intent retires.
 * The frozen bytes decode, an imported custody reads back unchanged, and a call of execute_intent gets ACTION_RETIRED before any effect.
 * No original-custody replay remains, because the execute_intent route is deleted.
 */
import { Database } from 'bun:sqlite';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { handleViewExport } from '../../src/projections/views/lifecycle/export.js';
import { WorkflowEventBase } from '../../src/events/schemas.js';
import { DECIDE_ONCE_CLAIM_STREAM } from '../../src/storage/sqlite/constants.js';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventStore } from '../../src/events/store.js';
import type { DispatchContext } from '../../src/dispatch/core/dispatch.js';
import { ACTION_RETIRED, retiredActionOf } from '../../src/registry.js';
import { decodeExecuteIntentBundle } from '../../src/verbs/execute/run-bundle.js';
import { makeTempDir, rmrfAsync } from '../../tools/test-helpers/temp-dir.js';
import { receiptOf } from '../unit/verbs/execute/fixtures.js';

const STREAM = 'historical-s7-writer';
const INTENT = 'synthesis-closeout';
const ARGS = { title: 'feat: retain original writer custody', prBody: '## Summary\n\nHistorical fixture.\n\n## Changes\n\n- Original effect.\n\n## Test Plan\n\n- Real stored custody.\n', baseBranch: 'main', headBranch: 'feature/history' };
const closes: (() => Promise<void>)[] = [];
afterEach(async () => { vi.restoreAllMocks(); for (const close of closes.splice(0).reverse()) await close(); });

/** S7 v1 sorts only top-level argument keys. This oracle does not call the production digest helper. */
function historicalDigest(args: Record<string, unknown>): string {
  return `sha256:${createHash('sha256').update(JSON.stringify({ intent: INTENT, streamId: STREAM,
    args: Object.keys(args).sort().map(key => [key, args[key]]) })).digest('hex')}`;
}

/** A fresh store in a scratch state directory. The append, claim and custody paths are real. */
async function fixture() {
  const state = makeTempDir('1928-history-'); const events = new EventStore(state); await events.initialize();
  closes.push(async () => { events.close(); await rmrfAsync(state); });
  return { state, events, backend: events.getAppender().ensureSqliteBackendSync() };
}

describe('S7 historical writer custody as data', () => {
  it('FrozenS7_OriginalMembershipDigestAndInterruptedBoundary', async () => {
    const saved = frozenHistory();
    expect(saved.capturedFrom).toBe('974401708411e9f94aee2aa75b81a4a285d672d0');
    expect(saved.requestDigest).toBe(historicalDigest(saved.args));
    const original = receiptOf({ success: true, data: saved.terminal.claim.result });
    const bytes = Buffer.from(saved.terminal.runBytesBase64, 'base64');
    const run = decodeExecuteIntentBundle(bytes);
    expect(original.bundleRefs?.[0]?.digest).toEqual({ algorithm: 'sha256', value: createHash('sha256').update(bytes).digest('hex') });
    expect(run).toMatchObject({ operationId: saved.terminal.operationId, requestDigest: saved.requestDigest, intent: INTENT, streamId: STREAM });
    expect(run).not.toHaveProperty('input');
    expect(saved.terminal.claim.streamId).toBe(STREAM);
    expect(saved.terminal.claim.requestDigest).toBe(saved.requestDigest);
    for (const [i, sequence] of saved.terminal.claim.sequences.entries()) {
      expect(saved.terminal.rows.find(row => row.sequence === sequence)).toMatchObject({ eventId: saved.terminal.claim.eventIds[i], timestamp: saved.terminal.claim.timestamps[i], type: 'orchestrate.intent_executed', data: { operationId: saved.terminal.operationId, requestDigest: saved.requestDigest, bundleRefs: original.bundleRefs } });
    }
    expect(saved.interrupted.terminalClaim).toBeNull();
    expect(saved.interrupted.rows.filter(row => row.type === 'orchestrate.intent_executed')).toEqual([]);
    const interruptedRun = decodeExecuteIntentBundle(Buffer.from(saved.interrupted.runBytesBase64, 'base64'));
    expect(interruptedRun).toMatchObject({ operationId: saved.interrupted.operationId, requestDigest: saved.requestDigest });
    expect(saved.interrupted.vcsRows.map(row => row.type)).toEqual(['pr.create.requested', 'pr.create.executed']);
    expect(saved.interrupted.postRetryClaim.result).toEqual(saved.interrupted.retry.data);
    expect(saved.interrupted.postRetryRows.filter(row => row.type === 'orchestrate.intent_executed')).toHaveLength(1);
  });

  /** The frozen failed terminal decodes as data: its receipt names the failure, and its run bytes decode to the same operation. */
  it('FrozenS7_FailedTerminal_DecodesAsData', () => {
    const saved = frozenFailedHistory();
    const receipt = receiptOf(saved.result);
    expect(receipt.outcome).toBe('failed');
    expect(saved.vcsRows).toEqual([]);
    const run = decodeExecuteIntentBundle(Buffer.from(saved.runBytesBase64, 'base64'));
    expect(run).toMatchObject({ operationId: saved.operationId, requestDigest: saved.requestDigest, intent: INTENT, streamId: STREAM, outcome: 'failed' });
  });

  /** An imported terminal custody reads back unchanged: the claim, its member rows, the provider rows and the content-addressed run bytes. */
  it('ImportedCustody_ReadsBackUnchanged', async () => {
    const f = await importedHistory();
    const claim = f.backend.lookupOperationClaim(f.original.operationId);
    expect(claim).toEqual(f.saved.terminal.claim);
    const receipt = receiptOf({ success: true, data: f.saved.terminal.claim.result });
    const ref = receipt.bundleRefs?.[0]; if (ref === undefined) throw new Error('Missing original run custody');
    expect(await f.events.bundleStore.resolve(ref.digest)).toEqual(f.bytes);
    expect(decodeExecuteIntentBundle(f.bytes)).toMatchObject({ operationId: f.original.operationId, requestDigest: historicalDigest(ARGS) });
    const rows = await f.events.query(STREAM);
    for (const sequence of f.saved.terminal.claim.sequences) {
      expect(rows.find(row => row.sequence === sequence)?.type).toBe('orchestrate.intent_executed');
    }
    expect((await f.events.query('vcs')).map(row => row.type)).toEqual(['pr.create.requested', 'pr.create.executed']);

    const output = join(f.state, 'history.zip');
    const result = await handleViewExport({ featureId: STREAM, output }, {
      stateDir: f.state, cwd: f.state, eventStore: f.events, enableTelemetry: false,
    });
    expect(result.data).toMatchObject({ exported: true, missingArtifacts: [] });
    const zip = await readFile(output);
    expect(zip.includes(Buffer.from('bundles/' + ref.digest.algorithm + '/' + ref.digest.value))).toBe(true);
    expect(zip.includes(f.bytes)).toBe(true);
  });

  it('HistoricalExport_ReportsIncompleteCustodyOnlyAfterTheCustodyEpoch', async () => {
    const f = await fixture();
    const type = 'orchestrate.intent_executed';
    const rows = [
      { schemaVersion: '1.0', data: { bundleRefs: 'old-format-data', next_actions: [{ verb: 'historical' }] } },
      { schemaVersion: '1.1', data: {} },
      { schemaVersion: '1.1', data: { bundleRefs: [{ digest: 'unreadable-reference' }] } },
    ];
    for (const [index, row] of rows.entries()) {
      f.backend.appendEvent(STREAM, {
        ...row, streamId: STREAM, sequence: index + 1, type, timestamp: '2026-11-27T00:00:00.000Z',
      });
    }
    const output = join(f.state, 'custody-diagnostics.zip');
    const result = await handleViewExport({ featureId: STREAM, output }, {
      stateDir: f.state, cwd: f.state, eventStore: f.events, enableTelemetry: false,
    });
    expect(result).toMatchObject({
      success: true,
      data: { missingArtifacts: [`bundles/${type}/2/bundleRefs`, `bundles/${type}/3/bundleRefs`] },
    });
    const archive = await readFile(output);
    expect(archive.includes(Buffer.from('"exportFormatVersion": 2'))).toBe(true);
    expect(archive.includes(Buffer.from('old-format-data'))).toBe(true);
    expect(archive.includes(Buffer.from('"next_actions":[{"verb":"historical"}]'))).toBe(true);
    expect(archive.includes(Buffer.from('unreadable-reference'))).toBe(true);
  });
});

describe('a call of the retired execute_intent', () => {
  /**
   * The closed retired-action table holds execute_intent with ACTION_RETIRED and the successor exarchos settle.
   * The MCP server refuses the call with that row before dispatch, so the imported custody, its claim and its rows do not move.
   */
  it('ExecuteIntent_OfAnImportedCustody_RefusesActionRetiredWithNoEffect', async () => {
    const f = await importedHistory(); const before = durableSnapshot(f.state);
    const call = { action: 'execute_intent', intent: INTENT, streamId: STREAM, operationId: f.original.operationId, args: ARGS };
    const row = retiredActionOf('exarchos_orchestrate', call);
    expect(row).toMatchObject({ tool: 'exarchos_orchestrate', action: 'execute_intent', code: ACTION_RETIRED, successor: 'exarchos settle' });

    const { V2_MCP_SERVER_CLASS: McpServer } = await import('../../src/contract/sdk/seam.js');
    const spy = vi.spyOn(McpServer.prototype, 'registerTool');
    const { createMcpServer } = await import('../../src/adapters/mcp/mcp.js');
    const ctx: DispatchContext = { stateDir: f.state, eventStore: f.events, enableTelemetry: false };
    createMcpServer(ctx, { grant: 'operator' });
    const registration = spy.mock.calls.find((entry) => entry[0] === 'exarchos_orchestrate');
    expect(registration).toBeDefined();
    const handler = registration![2] as (args: Record<string, unknown>) => Promise<{ structuredContent: { success: boolean; error?: { code: string; message: string } } }>;

    for (const args of [call, { ...call, operationId: 'history-fresh' }, { action: 'execute_intent' }]) {
      const result = await handler(args);
      expect(result.structuredContent.success).toBe(false);
      expect(result.structuredContent.error).toEqual({ code: ACTION_RETIRED, message: row?.message });
    }
    expect(durableSnapshot(f.state)).toEqual(before);
    expect(f.backend.lookupOperationClaim(f.original.operationId)).toEqual(f.saved.terminal.claim);
  });
});

/** One captured custody: its rows, its original run bytes, and its terminal claim when one exists. */
interface CapturedCustody {
  readonly operationId: string;
  readonly rows: readonly Record<string, unknown>[];
  readonly vcsRows: readonly Record<string, unknown>[];
  readonly runBytesBase64: string;
  readonly claim: ReturnType<typeof frozenHistory>['terminal']['claim'] | null;
}

/** Import original members and run bytes. SQL envelope serialization is reconstructed from captured values, not recaptured. */
async function importedCustody(original: CapturedCustody) {
  const f = await fixture();
  const rows = [...original.rows, ...original.vcsRows].map(row => WorkflowEventBase.passthrough().parse(row));
  for (const row of rows) f.backend.appendEvent(row.streamId, row);
  const bytes = Buffer.from(original.runBytesBase64, 'base64');
  const digest = await f.events.bundleStore.put(bytes);
  const claim = original.claim;
  if (claim !== null) {
    const members = claim.sequences.map((sequence, i) => {
      const matches = rows.filter(row => row.streamId === claim.streamId && row.sequence === sequence && row.eventId === claim.eventIds[i] && row.timestamp === claim.timestamps[i]);
      expect(matches).toHaveLength(1); return matches[0];
    });
    const db = new Database(join(f.state, 'exarchos.db'));
    try {
      db.prepare('INSERT INTO idempotency_claims (streamId,idempotencyKey,eventIds,sequences,timestamps,events_json,claimedAt) VALUES (?,?,?,?,?,?,?)')
        .run(DECIDE_ONCE_CLAIM_STREAM, original.operationId, JSON.stringify(claim.eventIds), JSON.stringify(claim.sequences), JSON.stringify(claim.timestamps), JSON.stringify({ version: 1, streamId: claim.streamId, requestDigest: claim.requestDigest, result: claim.result, events: members }), claim.timestamps[0]);
    } finally { db.close(); }
    expect(f.backend.lookupOperationClaim(original.operationId)).toEqual(claim);
    expect(receiptOf({ success: true, data: claim.result }).bundleRefs?.[0]?.digest).toEqual(digest);
  }
  return { ...f, original, bytes, digest };
}

/** Import the frozen terminal custody. */
async function importedHistory() {
  const saved = frozenHistory();
  return { ...(await importedCustody(saved.terminal)), saved };
}

/** Capture all durable rows and claims, including their exact serialized payloads, without synthesizing a projection. */
function durableSnapshot(state: string) {
  const db = new Database(join(state, 'exarchos.db'));
  try { return { events: db.prepare('SELECT * FROM events ORDER BY streamId,sequence').all(), claims: db.prepare('SELECT * FROM idempotency_claims ORDER BY streamId,idempotencyKey').all() }; }
  finally { db.close(); }
}

/** Parse frozen custody without regenerating original event IDs, timestamps or content-addressed bytes. */
function frozenHistory() {
  const originalBytes = Buffer.from(FROZEN_HISTORY_JSON, 'utf8');
  expect(createHash('sha256').update(originalBytes).digest('hex')).toBe('6b7adea884869122fd3061477adf9715100bae62a2c06db432450dd44133d0c1');
  const row = z.object({ sequence: z.number(), eventId: z.string(), timestamp: z.string(), operationId: z.string().optional(), type: z.string() }).passthrough();
  const claim = z.object({ streamId: z.string(), requestDigest: z.string(), result: z.unknown(), sequences: z.array(z.number()), eventIds: z.array(z.string()), timestamps: z.array(z.string()) });
  return z.object({
    capturedFrom: z.string(), args: z.record(z.string(), z.unknown()), requestDigest: z.string(),
    terminal: z.object({ operationId: z.string(), claim, rows: z.array(row), vcsRows: z.array(row), runBytesBase64: z.string() }),
    interrupted: z.object({ operationId: z.string(), terminalClaim: z.null(), rows: z.array(row), vcsRows: z.array(row), runBytesBase64: z.string(), retry: z.object({ data: z.unknown() }), postRetryClaim: claim, postRetryRows: z.array(row) }),
  }).parse(JSON.parse(originalBytes.toString('utf8')));
}

/** Parse the frozen failed terminal without regenerating original event IDs, timestamps or content-addressed bytes. */
function frozenFailedHistory() {
  const originalBytes = Buffer.from(FROZEN_FAILED_HISTORY_JSON, 'utf8');
  expect(createHash('sha256').update(originalBytes).digest('hex')).toBe('8f0e0dea840b0c6a776d22459c524c4355ca6bb7960e666ad9b193ac56272e6a');
  const row = z.object({ sequence: z.number(), eventId: z.string(), timestamp: z.string(), operationId: z.string().optional(), type: z.string() }).passthrough();
  const claim = z.object({ streamId: z.string(), requestDigest: z.string(), result: z.unknown(), sequences: z.array(z.number()), eventIds: z.array(z.string()), timestamps: z.array(z.string()) });
  const result = z.object({ success: z.boolean(), data: z.unknown(), error: z.object({ code: z.string(), message: z.string() }).passthrough() }).passthrough();
  const parsed = z.object({
    capturedFrom: z.string(), intent: z.literal(INTENT), streamId: z.literal(STREAM), args: z.record(z.string(), z.unknown()), requestDigest: z.string(),
    operationId: z.string(), result, claim, rows: z.array(row), vcsRows: z.array(row), runBytesBase64: z.string(),
  }).parse(JSON.parse(originalBytes.toString('utf8')));
  expect(parsed.capturedFrom).toBe('64a9cf732c1eaf30873d08e177c3c1a093343b7b');
  expect(parsed.requestDigest).toBe(historicalDigest(parsed.args));
  return parsed;
}

/**
 * The original failed terminal, captured from the last revision that compiled synthesis closeout.
 * The hash in frozenFailedHistory prevents silent recapture or normalization.
 */
const FROZEN_FAILED_HISTORY_JSON = String.raw`{
  "capturedFrom": "64a9cf732c1eaf30873d08e177c3c1a093343b7b",
  "intent": "synthesis-closeout",
  "streamId": "historical-s7-writer",
  "args": {
    "title": "feat: retain original writer custody",
    "prBody": "Missing required sections",
    "baseBranch": "main",
    "headBranch": "feature/history"
  },
  "requestDigest": "sha256:124aaeacb1c339cc00c9d9cff299a845ffd229a177fa1ce695f438ee207c5c7e",
  "operationId": "original-failed-body",
  "result": {
    "success": false,
    "data": {
      "operationId": "original-failed-body",
      "intent": "synthesis-closeout",
      "outcome": "failed",
      "leaves": [
        {
          "action": "validate_pr_body",
          "status": "failed",
          "events": []
        }
      ],
      "failedLeaf": "validate_pr_body",
      "tailSequence": 0,
      "requestDigest": "sha256:124aaeacb1c339cc00c9d9cff299a845ffd229a177fa1ce695f438ee207c5c7e",
      "failure": {
        "code": "INTENT_SEGMENT_FAILED",
        "message": "leaf 'validate_pr_body' failed: PR body is missing required section(s): Summary, Changes, Test Plan. PR body validation failed.\n  Missing: ## Summary\n  Missing: ## Changes\n  Missing: ## Test Plan\n\nRequired sections: Summary, Changes, Test Plan"
      },
      "interaction": {
        "leavesExecuted": 1,
        "eventsAppended": 0,
        "requests": 1,
        "deferred": [
          "correction-call-rate",
          "schema-rediscovery",
          "tokens-net-of-refetch",
          "suspensions"
        ]
      },
      "bundleRefs": [
        {
          "artifactId": "run-bundle:execute-intent-run:original-failed-body",
          "digest": {
            "algorithm": "sha256",
            "value": "28be35e49be98673943d562f8752e1911ee4c3cb26d1244e48da65facb45c09f"
          }
        }
      ]
    },
    "error": {
      "code": "INTENT_SEGMENT_FAILED",
      "message": "leaf 'validate_pr_body' failed: PR body is missing required section(s): Summary, Changes, Test Plan. PR body validation failed.\n  Missing: ## Summary\n  Missing: ## Changes\n  Missing: ## Test Plan\n\nRequired sections: Summary, Changes, Test Plan",
      "intentReceipt": {
        "operationId": "original-failed-body",
        "outcome": "failed",
        "failedLeaf": "validate_pr_body",
        "tailSequence": 0,
        "bundleRefs": [
          {
            "artifactId": "run-bundle:execute-intent-run:original-failed-body",
            "digest": {
              "algorithm": "sha256",
              "value": "28be35e49be98673943d562f8752e1911ee4c3cb26d1244e48da65facb45c09f"
            }
          }
        ],
        "leaves": [
          {
            "action": "validate_pr_body",
            "status": "failed",
            "events": 0
          }
        ]
      }
    }
  },
  "claim": {
    "streamId": "historical-s7-writer",
    "requestDigest": "sha256:124aaeacb1c339cc00c9d9cff299a845ffd229a177fa1ce695f438ee207c5c7e",
    "result": {
      "operationId": "original-failed-body",
      "intent": "synthesis-closeout",
      "outcome": "failed",
      "leaves": [
        {
          "action": "validate_pr_body",
          "status": "failed",
          "events": []
        }
      ],
      "failedLeaf": "validate_pr_body",
      "tailSequence": 0,
      "requestDigest": "sha256:124aaeacb1c339cc00c9d9cff299a845ffd229a177fa1ce695f438ee207c5c7e",
      "failure": {
        "code": "INTENT_SEGMENT_FAILED",
        "message": "leaf 'validate_pr_body' failed: PR body is missing required section(s): Summary, Changes, Test Plan. PR body validation failed.\n  Missing: ## Summary\n  Missing: ## Changes\n  Missing: ## Test Plan\n\nRequired sections: Summary, Changes, Test Plan"
      },
      "interaction": {
        "leavesExecuted": 1,
        "eventsAppended": 0,
        "requests": 1,
        "deferred": [
          "correction-call-rate",
          "schema-rediscovery",
          "tokens-net-of-refetch",
          "suspensions"
        ]
      },
      "bundleRefs": [
        {
          "artifactId": "run-bundle:execute-intent-run:original-failed-body",
          "digest": {
            "algorithm": "sha256",
            "value": "28be35e49be98673943d562f8752e1911ee4c3cb26d1244e48da65facb45c09f"
          }
        }
      ]
    },
    "eventIds": [
      "be5433ab-e08a-4ec5-b481-ca6278564344"
    ],
    "sequences": [
      2
    ],
    "timestamps": [
      "2026-11-23T22:22:36.762Z"
    ]
  },
  "rows": [
    {
      "streamId": "historical-s7-writer",
      "timestamp": "2026-11-23T22:22:36.738Z",
      "type": "workflow.started",
      "schemaVersion": "1.0",
      "data": {
        "featureId": "historical-s7-writer",
        "workflowType": "feature",
        "phase": "synthesize",
        "phaseAttemptId": "phase-attempt:historical-s7-writer"
      },
      "sequence": 1,
      "eventId": "60d31db8-9f68-418d-b854-d7d6aa9e4a60"
    },
    {
      "type": "orchestrate.intent_executed",
      "data": {
        "operationId": "original-failed-body",
        "intent": "synthesis-closeout",
        "outcome": "failed",
        "failedLeaf": "validate_pr_body",
        "leaves": [
          {
            "action": "validate_pr_body",
            "status": "failed",
            "sequences": []
          }
        ],
        "requestDigest": "sha256:124aaeacb1c339cc00c9d9cff299a845ffd229a177fa1ce695f438ee207c5c7e",
        "bundleRefs": [
          {
            "artifactId": "run-bundle:execute-intent-run:original-failed-body",
            "digest": {
              "algorithm": "sha256",
              "value": "28be35e49be98673943d562f8752e1911ee4c3cb26d1244e48da65facb45c09f"
            }
          }
        ]
      },
      "timestamp": "2026-11-23T22:22:36.762Z",
      "schemaVersion": "1.1",
      "operationId": "8acbbe14-841c-4e96-b023-738a65f8a5c1",
      "correlationId": "8acbbe14-841c-4e96-b023-738a65f8a5c1",
      "streamId": "historical-s7-writer",
      "sequence": 2,
      "eventId": "be5433ab-e08a-4ec5-b481-ca6278564344"
    }
  ],
  "vcsRows": [],
  "runBytesBase64": "eyJidW5kbGVWZXJzaW9uIjoiMS4wIiwiZmFpbGVkTGVhZiI6InZhbGlkYXRlX3ByX2JvZHkiLCJmYWlsdXJlIjp7ImNvZGUiOiJJTlRFTlRfU0VHTUVOVF9GQUlMRUQiLCJtZXNzYWdlIjoibGVhZiAndmFsaWRhdGVfcHJfYm9keScgZmFpbGVkOiBQUiBib2R5IGlzIG1pc3NpbmcgcmVxdWlyZWQgc2VjdGlvbihzKTogU3VtbWFyeSwgQ2hhbmdlcywgVGVzdCBQbGFuLiBQUiBib2R5IHZhbGlkYXRpb24gZmFpbGVkLlxuICBNaXNzaW5nOiAjIyBTdW1tYXJ5XG4gIE1pc3Npbmc6ICMjIENoYW5nZXNcbiAgTWlzc2luZzogIyMgVGVzdCBQbGFuXG5cblJlcXVpcmVkIHNlY3Rpb25zOiBTdW1tYXJ5LCBDaGFuZ2VzLCBUZXN0IFBsYW4ifSwiaW50ZW50Ijoic3ludGhlc2lzLWNsb3Nlb3V0IiwiaW50ZXJhY3Rpb24iOnsiZGVmZXJyZWQiOlsiY29ycmVjdGlvbi1jYWxsLXJhdGUiLCJzY2hlbWEtcmVkaXNjb3ZlcnkiLCJ0b2tlbnMtbmV0LW9mLXJlZmV0Y2giLCJzdXNwZW5zaW9ucyJdLCJldmVudHNBcHBlbmRlZCI6MCwibGVhdmVzRXhlY3V0ZWQiOjEsInJlcXVlc3RzIjoxfSwia2luZCI6ImV4ZWN1dGUtaW50ZW50LXJ1biIsImxlYXZlcyI6W3siYWN0aW9uIjoidmFsaWRhdGVfcHJfYm9keSIsImFyZ3MiOnsiYm9keSI6Ik1pc3NpbmcgcmVxdWlyZWQgc2VjdGlvbnMiLCJlbmZvcmNlIjp0cnVlLCJmZWF0dXJlSWQiOiJoaXN0b3JpY2FsLXM3LXdyaXRlciJ9LCJkaXNwb3NpdGlvbiI6eyJoYW5kbGVyIjp7ImVycm9yIjp7ImNvZGUiOiJQUl9CT0RZX0lOQ09NUExFVEUiLCJtZXNzYWdlIjoiUFIgYm9keSBpcyBtaXNzaW5nIHJlcXVpcmVkIHNlY3Rpb24ocyk6IFN1bW1hcnksIENoYW5nZXMsIFRlc3QgUGxhbi4gUFIgYm9keSB2YWxpZGF0aW9uIGZhaWxlZC5cbiAgTWlzc2luZzogIyMgU3VtbWFyeVxuICBNaXNzaW5nOiAjIyBDaGFuZ2VzXG4gIE1pc3Npbmc6ICMjIFRlc3QgUGxhblxuXG5SZXF1aXJlZCBzZWN0aW9uczogU3VtbWFyeSwgQ2hhbmdlcywgVGVzdCBQbGFuIn0sInN1Y2Nlc3MiOmZhbHNlfSwia2luZCI6Imludm9rZWQifSwiZW5kZWRBdCI6IjIwMjYtMTEtMjNUMjI6MjI6MzYuNzU2WiIsImV2ZW50cyI6W10sImluZGV4IjowLCJvYnNlcnZhdGlvblN0cmVhbUlkIjoiaGlzdG9yaWNhbC1zNy13cml0ZXIiLCJvbkZhaWwiOiJzdG9wIiwic3RhcnRlZEF0IjoiMjAyNi0xMS0yM1QyMjoyMjozNi43NTNaIiwidG9vbCI6ImV4YXJjaG9zX29yY2hlc3RyYXRlIiwidmVyZGljdCI6eyJmYWlsdXJlIjp7ImNvZGUiOiJJTlRFTlRfU0VHTUVOVF9GQUlMRUQiLCJtZXNzYWdlIjoibGVhZiAndmFsaWRhdGVfcHJfYm9keScgZmFpbGVkOiBQUiBib2R5IGlzIG1pc3NpbmcgcmVxdWlyZWQgc2VjdGlvbihzKTogU3VtbWFyeSwgQ2hhbmdlcywgVGVzdCBQbGFuLiBQUiBib2R5IHZhbGlkYXRpb24gZmFpbGVkLlxuICBNaXNzaW5nOiAjIyBTdW1tYXJ5XG4gIE1pc3Npbmc6ICMjIENoYW5nZXNcbiAgTWlzc2luZzogIyMgVGVzdCBQbGFuXG5cblJlcXVpcmVkIHNlY3Rpb25zOiBTdW1tYXJ5LCBDaGFuZ2VzLCBUZXN0IFBsYW4ifSwic3RhdHVzIjoiZmFpbGVkIn19XSwib3BlcmF0aW9uSWQiOiJvcmlnaW5hbC1mYWlsZWQtYm9keSIsIm91dGNvbWUiOiJmYWlsZWQiLCJyZXF1ZXN0RGlnZXN0Ijoic2hhMjU2OjEyNGFhZWFjYjFjMzM5Y2MwMGM5ZDljZmYyOTlhODQ1ZmZkMjI5YTE3N2ZhMWNlNjk1ZjQzOGVlMjA3YzVjN2UiLCJzdHJlYW1JZCI6Imhpc3RvcmljYWwtczctd3JpdGVyIiwidGFpbFNlcXVlbmNlIjowfQo="
}
`;

/** Original capture06 file bytes. The hash in frozenHistory prevents silent recapture or normalization. */
const FROZEN_HISTORY_JSON = String.raw`{
  "capturedFrom": "974401708411e9f94aee2aa75b81a4a285d672d0",
  "intent": "synthesis-closeout",
  "streamId": "historical-s7-writer",
  "args": {
    "title": "feat: retain original writer custody",
    "prBody": "## Summary\n\nHistorical fixture.\n\n## Changes\n\n- Original effect.\n\n## Test Plan\n\n- Real stored custody.\n",
    "baseBranch": "main",
    "headBranch": "feature/history"
  },
  "requestDigest": "sha256:9adb8308215f54711f96d4433b16073e9d45e4aba891a4d26673a97c6fe1d9db",
  "terminal": {
    "operationId": "history-terminal",
    "claim": {
      "streamId": "historical-s7-writer",
      "requestDigest": "sha256:9adb8308215f54711f96d4433b16073e9d45e4aba891a4d26673a97c6fe1d9db",
      "result": {
        "operationId": "history-terminal",
        "intent": "synthesis-closeout",
        "outcome": "committed",
        "leaves": [
          {
            "action": "validate_pr_body",
            "status": "passed",
            "events": []
          },
          {
            "action": "create_pr",
            "status": "passed",
            "events": [
              {
                "type": "pr.create.requested",
                "streamId": "vcs",
                "sequence": 1
              },
              {
                "type": "pr.create.executed",
                "streamId": "vcs",
                "sequence": 2
              }
            ]
          }
        ],
        "tailSequence": 0,
        "requestDigest": "sha256:9adb8308215f54711f96d4433b16073e9d45e4aba891a4d26673a97c6fe1d9db",
        "interaction": {
          "leavesExecuted": 2,
          "eventsAppended": 2,
          "requests": 1,
          "deferred": [
            "correction-call-rate",
            "schema-rediscovery",
            "tokens-net-of-refetch",
            "suspensions"
          ]
        },
        "bundleRefs": [
          {
            "artifactId": "run-bundle:execute-intent-run:history-terminal",
            "digest": {
              "algorithm": "sha256",
              "value": "3fa9abe6fa73aad0ed539f71e7f7e73721db346f550499d86efcff0c44e657e5"
            }
          }
        ]
      },
      "eventIds": [
        "84dbdaa9-2bb5-488b-af78-001646e5d267"
      ],
      "sequences": [
        2
      ],
      "timestamps": [
        "2026-11-14T12:24:10.354Z"
      ]
    },
    "rows": [
      {
        "streamId": "historical-s7-writer",
        "timestamp": "2026-11-14T12:24:10.318Z",
        "type": "workflow.started",
        "schemaVersion": "1.0",
        "data": {
          "featureId": "historical-s7-writer",
          "workflowType": "feature",
          "phase": "synthesize",
          "phaseAttemptId": "phase-attempt:historical-s7-writer"
        },
        "sequence": 1,
        "eventId": "1600030c-8469-4b1c-8be9-413ac6aec84a"
      },
      {
        "type": "orchestrate.intent_executed",
        "data": {
          "operationId": "history-terminal",
          "intent": "synthesis-closeout",
          "outcome": "committed",
          "leaves": [
            {
              "action": "validate_pr_body",
              "status": "passed",
              "sequences": []
            },
            {
              "action": "create_pr",
              "status": "passed",
              "sequences": [
                1,
                2
              ]
            }
          ],
          "requestDigest": "sha256:9adb8308215f54711f96d4433b16073e9d45e4aba891a4d26673a97c6fe1d9db",
          "bundleRefs": [
            {
              "artifactId": "run-bundle:execute-intent-run:history-terminal",
              "digest": {
                "algorithm": "sha256",
                "value": "3fa9abe6fa73aad0ed539f71e7f7e73721db346f550499d86efcff0c44e657e5"
              }
            }
          ]
        },
        "timestamp": "2026-11-14T12:24:10.354Z",
        "schemaVersion": "1.1",
        "operationId": "e70dfe2e-129c-4e49-970b-591bc31ab581",
        "correlationId": "e70dfe2e-129c-4e49-970b-591bc31ab581",
        "streamId": "historical-s7-writer",
        "sequence": 2,
        "eventId": "84dbdaa9-2bb5-488b-af78-001646e5d267"
      }
    ],
    "vcsRows": [
      {
        "streamId": "vcs",
        "timestamp": "2026-11-14T12:24:10.348Z",
        "type": "pr.create.requested",
        "correlationId": "e70dfe2e-129c-4e49-970b-591bc31ab581",
        "operationId": "history-terminal:leaf-1:create_pr",
        "schemaVersion": "1.0",
        "data": {
          "operationId": "5ecb6698-22a8-4f29-ac4a-14c2532bd783",
          "title": "feat: retain original writer custody",
          "body": "## Summary\n\nHistorical fixture.\n\n## Changes\n\n- Original effect.\n\n## Test Plan\n\n- Real stored custody.\n",
          "base": "main",
          "head": "feature/history"
        },
        "idempotencyKey": "pr.create.requested:history-terminal:leaf-1:create_pr",
        "sequence": 1,
        "eventId": "5cd17241-8fe2-495b-b23e-319e166d1b3d"
      },
      {
        "streamId": "vcs",
        "timestamp": "2026-11-14T12:24:10.349Z",
        "type": "pr.create.executed",
        "correlationId": "e70dfe2e-129c-4e49-970b-591bc31ab581",
        "operationId": "history-terminal:leaf-1:create_pr",
        "schemaVersion": "1.0",
        "data": {
          "operationId": "5ecb6698-22a8-4f29-ac4a-14c2532bd783",
          "prNumber": 42,
          "url": "https://example.invalid/pr/42"
        },
        "idempotencyKey": "pr.create.executed:history-terminal:leaf-1:create_pr",
        "sequence": 2,
        "eventId": "156bb500-2342-48bf-895f-98b4cecf87ca"
      }
    ],
    "runBytesBase64": "eyJidW5kbGVWZXJzaW9uIjoiMS4wIiwiaW50ZW50Ijoic3ludGhlc2lzLWNsb3Nlb3V0IiwiaW50ZXJhY3Rpb24iOnsiZGVmZXJyZWQiOlsiY29ycmVjdGlvbi1jYWxsLXJhdGUiLCJzY2hlbWEtcmVkaXNjb3ZlcnkiLCJ0b2tlbnMtbmV0LW9mLXJlZmV0Y2giLCJzdXNwZW5zaW9ucyJdLCJldmVudHNBcHBlbmRlZCI6MiwibGVhdmVzRXhlY3V0ZWQiOjIsInJlcXVlc3RzIjoxfSwia2luZCI6ImV4ZWN1dGUtaW50ZW50LXJ1biIsImxlYXZlcyI6W3siYWN0aW9uIjoidmFsaWRhdGVfcHJfYm9keSIsImFyZ3MiOnsiYm9keSI6IiMjIFN1bW1hcnlcblxuSGlzdG9yaWNhbCBmaXh0dXJlLlxuXG4jIyBDaGFuZ2VzXG5cbi0gT3JpZ2luYWwgZWZmZWN0LlxuXG4jIyBUZXN0IFBsYW5cblxuLSBSZWFsIHN0b3JlZCBjdXN0b2R5LlxuIiwiZW5mb3JjZSI6dHJ1ZSwiZmVhdHVyZUlkIjoiaGlzdG9yaWNhbC1zNy13cml0ZXIifSwiZGlzcG9zaXRpb24iOnsiaGFuZGxlciI6eyJzdWNjZXNzIjp0cnVlfSwia2luZCI6Imludm9rZWQifSwiZW5kZWRBdCI6IjIwMjYtMTEtMTRUMTI6MjQ6MTAuMzQ3WiIsImV2ZW50cyI6W10sImluZGV4IjowLCJvYnNlcnZhdGlvblN0cmVhbUlkIjoiaGlzdG9yaWNhbC1zNy13cml0ZXIiLCJvbkZhaWwiOiJzdG9wIiwic3RhcnRlZEF0IjoiMjAyNi0xMS0xNFQxMjoyNDoxMC4zNDVaIiwidG9vbCI6ImV4YXJjaG9zX29yY2hlc3RyYXRlIiwidmVyZGljdCI6eyJzdGF0dXMiOiJwYXNzZWQifX0seyJhY3Rpb24iOiJjcmVhdGVfcHIiLCJhcmdzIjp7ImJhc2UiOiJtYWluIiwiYm9keSI6IiMjIFN1bW1hcnlcblxuSGlzdG9yaWNhbCBmaXh0dXJlLlxuXG4jIyBDaGFuZ2VzXG5cbi0gT3JpZ2luYWwgZWZmZWN0LlxuXG4jIyBUZXN0IFBsYW5cblxuLSBSZWFsIHN0b3JlZCBjdXN0b2R5LlxuIiwiZmVhdHVyZUlkIjoiaGlzdG9yaWNhbC1zNy13cml0ZXIiLCJoZWFkIjoiZmVhdHVyZS9oaXN0b3J5IiwidGl0bGUiOiJmZWF0OiByZXRhaW4gb3JpZ2luYWwgd3JpdGVyIGN1c3RvZHkifSwiZGlzcG9zaXRpb24iOnsiaGFuZGxlciI6eyJzdWNjZXNzIjp0cnVlfSwia2luZCI6Imludm9rZWQifSwiZW5kZWRBdCI6IjIwMjYtMTEtMTRUMTI6MjQ6MTAuMzQ5WiIsImV2ZW50cyI6W3sic2VxdWVuY2UiOjEsInN0cmVhbUlkIjoidmNzIiwidHlwZSI6InByLmNyZWF0ZS5yZXF1ZXN0ZWQifSx7InNlcXVlbmNlIjoyLCJzdHJlYW1JZCI6InZjcyIsInR5cGUiOiJwci5jcmVhdGUuZXhlY3V0ZWQifV0sImluZGV4IjoxLCJvYnNlcnZhdGlvblN0cmVhbUlkIjoidmNzIiwib25GYWlsIjoic3RvcCIsInN0YXJ0ZWRBdCI6IjIwMjYtMTEtMTRUMTI6MjQ6MTAuMzQ3WiIsInRvb2wiOiJleGFyY2hvc19vcmNoZXN0cmF0ZSIsInZlcmRpY3QiOnsic3RhdHVzIjoicGFzc2VkIn19XSwib3BlcmF0aW9uSWQiOiJoaXN0b3J5LXRlcm1pbmFsIiwib3V0Y29tZSI6ImNvbW1pdHRlZCIsInJlcXVlc3REaWdlc3QiOiJzaGEyNTY6OWFkYjgzMDgyMTVmNTQ3MTFmOTZkNDQzM2IxNjA3M2U5ZDQ1ZTRhYmE4OTFhNGQyNjY3M2E5N2M2ZmUxZDlkYiIsInN0cmVhbUlkIjoiaGlzdG9yaWNhbC1zNy13cml0ZXIiLCJ0YWlsU2VxdWVuY2UiOjB9Cg=="
  },
  "interrupted": {
    "operationId": "history-interrupted",
    "rows": [
      {
        "streamId": "historical-s7-writer",
        "timestamp": "2026-11-14T12:24:10.359Z",
        "type": "workflow.started",
        "schemaVersion": "1.0",
        "data": {
          "featureId": "historical-s7-writer",
          "workflowType": "feature",
          "phase": "synthesize",
          "phaseAttemptId": "phase-attempt:historical-s7-writer"
        },
        "sequence": 1,
        "eventId": "59cd1fd2-c9ef-438f-be12-0314a71205b2"
      }
    ],
    "vcsRows": [
      {
        "streamId": "vcs",
        "timestamp": "2026-11-14T12:24:10.364Z",
        "type": "pr.create.requested",
        "correlationId": "9e59e717-7e38-4f8e-9680-201b7ad57efd",
        "operationId": "history-interrupted:leaf-1:create_pr",
        "schemaVersion": "1.0",
        "data": {
          "operationId": "8077d572-9a85-4c78-a482-d83214503dcd",
          "title": "feat: retain original writer custody",
          "body": "## Summary\n\nHistorical fixture.\n\n## Changes\n\n- Original effect.\n\n## Test Plan\n\n- Real stored custody.\n",
          "base": "main",
          "head": "feature/history"
        },
        "idempotencyKey": "pr.create.requested:history-interrupted:leaf-1:create_pr",
        "sequence": 1,
        "eventId": "a659d823-621c-4959-b957-f521fe46e224"
      },
      {
        "streamId": "vcs",
        "timestamp": "2026-11-14T12:24:10.364Z",
        "type": "pr.create.executed",
        "correlationId": "9e59e717-7e38-4f8e-9680-201b7ad57efd",
        "operationId": "history-interrupted:leaf-1:create_pr",
        "schemaVersion": "1.0",
        "data": {
          "operationId": "8077d572-9a85-4c78-a482-d83214503dcd",
          "prNumber": 42,
          "url": "https://example.invalid/pr/42"
        },
        "idempotencyKey": "pr.create.executed:history-interrupted:leaf-1:create_pr",
        "sequence": 2,
        "eventId": "298c6613-19b2-4dab-af8e-ac17028560f9"
      }
    ],
    "runBytesBase64": "eyJidW5kbGVWZXJzaW9uIjoiMS4wIiwiaW50ZW50Ijoic3ludGhlc2lzLWNsb3Nlb3V0IiwiaW50ZXJhY3Rpb24iOnsiZGVmZXJyZWQiOlsiY29ycmVjdGlvbi1jYWxsLXJhdGUiLCJzY2hlbWEtcmVkaXNjb3ZlcnkiLCJ0b2tlbnMtbmV0LW9mLXJlZmV0Y2giLCJzdXNwZW5zaW9ucyJdLCJldmVudHNBcHBlbmRlZCI6MiwibGVhdmVzRXhlY3V0ZWQiOjIsInJlcXVlc3RzIjoxfSwia2luZCI6ImV4ZWN1dGUtaW50ZW50LXJ1biIsImxlYXZlcyI6W3siYWN0aW9uIjoidmFsaWRhdGVfcHJfYm9keSIsImFyZ3MiOnsiYm9keSI6IiMjIFN1bW1hcnlcblxuSGlzdG9yaWNhbCBmaXh0dXJlLlxuXG4jIyBDaGFuZ2VzXG5cbi0gT3JpZ2luYWwgZWZmZWN0LlxuXG4jIyBUZXN0IFBsYW5cblxuLSBSZWFsIHN0b3JlZCBjdXN0b2R5LlxuIiwiZW5mb3JjZSI6dHJ1ZSwiZmVhdHVyZUlkIjoiaGlzdG9yaWNhbC1zNy13cml0ZXIifSwiZGlzcG9zaXRpb24iOnsiaGFuZGxlciI6eyJzdWNjZXNzIjp0cnVlfSwia2luZCI6Imludm9rZWQifSwiZW5kZWRBdCI6IjIwMjYtMTEtMTRUMTI6MjQ6MTAuMzY0WiIsImV2ZW50cyI6W10sImluZGV4IjowLCJvYnNlcnZhdGlvblN0cmVhbUlkIjoiaGlzdG9yaWNhbC1zNy13cml0ZXIiLCJvbkZhaWwiOiJzdG9wIiwic3RhcnRlZEF0IjoiMjAyNi0xMS0xNFQxMjoyNDoxMC4zNjRaIiwidG9vbCI6ImV4YXJjaG9zX29yY2hlc3RyYXRlIiwidmVyZGljdCI6eyJzdGF0dXMiOiJwYXNzZWQifX0seyJhY3Rpb24iOiJjcmVhdGVfcHIiLCJhcmdzIjp7ImJhc2UiOiJtYWluIiwiYm9keSI6IiMjIFN1bW1hcnlcblxuSGlzdG9yaWNhbCBmaXh0dXJlLlxuXG4jIyBDaGFuZ2VzXG5cbi0gT3JpZ2luYWwgZWZmZWN0LlxuXG4jIyBUZXN0IFBsYW5cblxuLSBSZWFsIHN0b3JlZCBjdXN0b2R5LlxuIiwiZmVhdHVyZUlkIjoiaGlzdG9yaWNhbC1zNy13cml0ZXIiLCJoZWFkIjoiZmVhdHVyZS9oaXN0b3J5IiwidGl0bGUiOiJmZWF0OiByZXRhaW4gb3JpZ2luYWwgd3JpdGVyIGN1c3RvZHkifSwiZGlzcG9zaXRpb24iOnsiaGFuZGxlciI6eyJzdWNjZXNzIjp0cnVlfSwia2luZCI6Imludm9rZWQifSwiZW5kZWRBdCI6IjIwMjYtMTEtMTRUMTI6MjQ6MTAuMzY1WiIsImV2ZW50cyI6W3sic2VxdWVuY2UiOjEsInN0cmVhbUlkIjoidmNzIiwidHlwZSI6InByLmNyZWF0ZS5yZXF1ZXN0ZWQifSx7InNlcXVlbmNlIjoyLCJzdHJlYW1JZCI6InZjcyIsInR5cGUiOiJwci5jcmVhdGUuZXhlY3V0ZWQifV0sImluZGV4IjoxLCJvYnNlcnZhdGlvblN0cmVhbUlkIjoidmNzIiwib25GYWlsIjoic3RvcCIsInN0YXJ0ZWRBdCI6IjIwMjYtMTEtMTRUMTI6MjQ6MTAuMzY0WiIsInRvb2wiOiJleGFyY2hvc19vcmNoZXN0cmF0ZSIsInZlcmRpY3QiOnsic3RhdHVzIjoicGFzc2VkIn19XSwib3BlcmF0aW9uSWQiOiJoaXN0b3J5LWludGVycnVwdGVkIiwib3V0Y29tZSI6ImNvbW1pdHRlZCIsInJlcXVlc3REaWdlc3QiOiJzaGEyNTY6OWFkYjgzMDgyMTVmNTQ3MTFmOTZkNDQzM2IxNjA3M2U5ZDQ1ZTRhYmE4OTFhNGQyNjY3M2E5N2M2ZmUxZDlkYiIsInN0cmVhbUlkIjoiaGlzdG9yaWNhbC1zNy13cml0ZXIiLCJ0YWlsU2VxdWVuY2UiOjB9Cg==",
    "terminalClaim": null,
    "retry": {
      "success": true,
      "data": {
        "operationId": "history-interrupted",
        "intent": "synthesis-closeout",
        "outcome": "committed",
        "leaves": [
          {
            "action": "validate_pr_body",
            "status": "passed",
            "events": []
          },
          {
            "action": "create_pr",
            "status": "passed",
            "events": [
              {
                "type": "pr.create.requested",
                "streamId": "vcs",
                "sequence": 1
              },
              {
                "type": "pr.create.executed",
                "streamId": "vcs",
                "sequence": 2
              }
            ]
          }
        ],
        "tailSequence": 0,
        "requestDigest": "sha256:9adb8308215f54711f96d4433b16073e9d45e4aba891a4d26673a97c6fe1d9db",
        "interaction": {
          "leavesExecuted": 2,
          "eventsAppended": 2,
          "requests": 1,
          "deferred": [
            "correction-call-rate",
            "schema-rediscovery",
            "tokens-net-of-refetch",
            "suspensions"
          ]
        },
        "bundleRefs": [
          {
            "artifactId": "run-bundle:execute-intent-run:history-interrupted",
            "digest": {
              "algorithm": "sha256",
              "value": "a796f4c567ca4a0d10bf81a555afcc531b00d87e802a8003b1f1545cf6250565"
            }
          }
        ]
      }
    },
    "postRetryClaim": {
      "streamId": "historical-s7-writer",
      "requestDigest": "sha256:9adb8308215f54711f96d4433b16073e9d45e4aba891a4d26673a97c6fe1d9db",
      "result": {
        "operationId": "history-interrupted",
        "intent": "synthesis-closeout",
        "outcome": "committed",
        "leaves": [
          {
            "action": "validate_pr_body",
            "status": "passed",
            "events": []
          },
          {
            "action": "create_pr",
            "status": "passed",
            "events": [
              {
                "type": "pr.create.requested",
                "streamId": "vcs",
                "sequence": 1
              },
              {
                "type": "pr.create.executed",
                "streamId": "vcs",
                "sequence": 2
              }
            ]
          }
        ],
        "tailSequence": 0,
        "requestDigest": "sha256:9adb8308215f54711f96d4433b16073e9d45e4aba891a4d26673a97c6fe1d9db",
        "interaction": {
          "leavesExecuted": 2,
          "eventsAppended": 2,
          "requests": 1,
          "deferred": [
            "correction-call-rate",
            "schema-rediscovery",
            "tokens-net-of-refetch",
            "suspensions"
          ]
        },
        "bundleRefs": [
          {
            "artifactId": "run-bundle:execute-intent-run:history-interrupted",
            "digest": {
              "algorithm": "sha256",
              "value": "a796f4c567ca4a0d10bf81a555afcc531b00d87e802a8003b1f1545cf6250565"
            }
          }
        ]
      },
      "eventIds": [
        "cd242e60-66d5-4443-a123-192e35858bca"
      ],
      "sequences": [
        2
      ],
      "timestamps": [
        "2026-11-14T12:24:10.371Z"
      ]
    },
    "postRetryRows": [
      {
        "streamId": "historical-s7-writer",
        "timestamp": "2026-11-14T12:24:10.359Z",
        "type": "workflow.started",
        "schemaVersion": "1.0",
        "data": {
          "featureId": "historical-s7-writer",
          "workflowType": "feature",
          "phase": "synthesize",
          "phaseAttemptId": "phase-attempt:historical-s7-writer"
        },
        "sequence": 1,
        "eventId": "59cd1fd2-c9ef-438f-be12-0314a71205b2"
      },
      {
        "type": "orchestrate.intent_executed",
        "data": {
          "operationId": "history-interrupted",
          "intent": "synthesis-closeout",
          "outcome": "committed",
          "leaves": [
            {
              "action": "validate_pr_body",
              "status": "passed",
              "sequences": []
            },
            {
              "action": "create_pr",
              "status": "passed",
              "sequences": [
                1,
                2
              ]
            }
          ],
          "requestDigest": "sha256:9adb8308215f54711f96d4433b16073e9d45e4aba891a4d26673a97c6fe1d9db",
          "bundleRefs": [
            {
              "artifactId": "run-bundle:execute-intent-run:history-interrupted",
              "digest": {
                "algorithm": "sha256",
                "value": "a796f4c567ca4a0d10bf81a555afcc531b00d87e802a8003b1f1545cf6250565"
              }
            }
          ]
        },
        "timestamp": "2026-11-14T12:24:10.371Z",
        "schemaVersion": "1.1",
        "operationId": "44608f02-c3a5-4f21-947d-670b3b535fb7",
        "correlationId": "44608f02-c3a5-4f21-947d-670b3b535fb7",
        "streamId": "historical-s7-writer",
        "sequence": 2,
        "eventId": "cd242e60-66d5-4443-a123-192e35858bca"
      }
    ]
  }
}
`;
