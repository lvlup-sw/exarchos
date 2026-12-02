/**
 * The registered-actions snapshot: the one checked-in pin of the verb set and the event types.
 *
 * The snapshot is a projection of `src/registry/` and the event annotations. One acceptance test
 * compares it with the live registry. To regenerate it after a deliberate change, run
 * `npx tsx tools/audit/registered-actions-denominator.ts`. The script keeps the hand-recorded
 * `note` and `storedShapes` fields.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { EVENT_ANNOTATIONS } from '../../src/events/event-annotations.js';
import { TOOL_REGISTRY } from '../../src/registry.js';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const REGISTERED_ACTIONS_SNAPSHOT_FILE = path.join(
  REPO_ROOT,
  'tools/audit/registered-actions-snapshot.json',
);

const VISIBLE_TOOL_NAMES: readonly string[] = ['remit'];

export interface SnapshotTool {
  readonly name: string;
  readonly hidden: boolean;
  readonly actions: readonly string[];
}

export interface SnapshotEvent {
  readonly type: string;
  readonly lifecycle: string;
  readonly tier: string;
  readonly rationale?: string;
}

export interface RegisteredActionsSnapshot {
  readonly counts: {
    readonly tools: number;
    readonly visibleTools: number;
    readonly actions: number;
    readonly eventTypes: number;
  };
  readonly tools: readonly SnapshotTool[];
  readonly eventTypes: readonly SnapshotEvent[];
}

function byName(left: string, right: string): number {
  return left.localeCompare(right);
}

export function measureLiveRegisteredActions(): Pick<
  RegisteredActionsSnapshot,
  'counts' | 'tools' | 'eventTypes'
> {
  const tools = TOOL_REGISTRY.map((tool) => ({
    name: tool.name,
    hidden: tool.hidden === true,
    actions: tool.actions.map((action) => action.name).sort(byName),
  })).sort((left, right) => byName(left.name, right.name));
  const eventTypes = Object.entries(EVENT_ANNOTATIONS)
    .map(([type, registration]) => {
      const event: SnapshotEvent = {
        type,
        lifecycle: registration.lifecycle,
        tier: registration.tier,
      };
      return 'rationale' in registration && typeof registration.rationale === 'string'
        ? { ...event, rationale: registration.rationale }
        : event;
    })
    .sort((left, right) => byName(left.type, right.type));
  return {
    counts: {
      tools: tools.length,
      visibleTools: tools.filter((tool) => !tool.hidden).length,
      actions: tools.reduce((count, tool) => count + tool.actions.length, 0),
      eventTypes: eventTypes.length,
    },
    tools,
    eventTypes,
  };
}

export function readRegisteredActionsSnapshot(
  snapshotFile: string = REGISTERED_ACTIONS_SNAPSHOT_FILE,
): RegisteredActionsSnapshot {
  return JSON.parse(readFileSync(snapshotFile, 'utf8')) as RegisteredActionsSnapshot;
}

export function snapshotMatchesLiveRegistry(
  recorded: RegisteredActionsSnapshot = readRegisteredActionsSnapshot(),
  live: ReturnType<typeof measureLiveRegisteredActions> = measureLiveRegisteredActions(),
): boolean {
  return (
    JSON.stringify(recorded.counts) === JSON.stringify(live.counts) &&
    JSON.stringify(recorded.tools) === JSON.stringify(live.tools) &&
    JSON.stringify(recorded.eventTypes) === JSON.stringify(live.eventTypes) &&
    recorded.counts.visibleTools === VISIBLE_TOOL_NAMES.length &&
    JSON.stringify(recorded.tools.filter((tool) => !tool.hidden).map((tool) => tool.name).sort(byName)) ===
      JSON.stringify([...VISIBLE_TOOL_NAMES].sort())
  );
}

/** The text of the snapshot file for the live registry, with the recorded fields of `previous` kept. */
function renderRegisteredActionsSnapshot(previous: unknown, capturedAt: string): string {
  const live = measureLiveRegisteredActions();
  const recorded = typeof previous === 'object' && previous !== null ? previous : {};
  const snapshot = {
    note: Reflect.get(recorded, 'note'),
    capturedAt,
    counts: live.counts,
    tools: live.tools,
    eventTypes: live.eventTypes,
    storedShapes: Reflect.get(recorded, 'storedShapes'),
  };
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}

/** Writes the snapshot from the live registry. It changes the capture date only when the content changes. */
function regenerate(snapshotFile: string = REGISTERED_ACTIONS_SNAPSHOT_FILE): void {
  const before = readFileSync(snapshotFile, 'utf8');
  const previous: unknown = JSON.parse(before);
  const previousDate = Reflect.get(typeof previous === 'object' && previous !== null ? previous : {}, 'capturedAt');
  const kept = renderRegisteredActionsSnapshot(previous, typeof previousDate === 'string' ? previousDate : '');
  if (kept === before) {
    console.log(`${path.relative(REPO_ROOT, snapshotFile)} already matches the live registry`);
    return;
  }
  writeFileSync(snapshotFile, renderRegisteredActionsSnapshot(previous, new Date().toISOString().slice(0, 10)));
  console.log(`wrote ${path.relative(REPO_ROOT, snapshotFile)}`);
}

/**
 * The compiled CLI surface and the proof fixtures are gone.
 * The check is true when those generated files stay absent.
 */
export function generatedProjectionsMatchLive(): boolean {
  const generatedDir = path.join(REPO_ROOT, 'src/contract/cli/generated');
  const compilerDir = path.join(REPO_ROOT, 'src/contract/compiler/generated');
  return (
    !existsSync(path.join(generatedDir, 'cli-surface.json')) &&
    !existsSync(path.join(compilerDir, 'proof-fixtures.json'))
  );
}

const invokedAs = process.argv[1];
if (invokedAs !== undefined && import.meta.url === pathToFileURL(path.resolve(invokedAs)).href) {
  regenerate();
}
