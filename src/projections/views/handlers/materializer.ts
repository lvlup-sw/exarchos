import type { WorkflowEvent } from '../../../events/schemas.js';
import { ViewMaterializer, type ViewProjection } from '../materializer.js';
import { SnapshotStore } from '../snapshot-store.js';
import { WORKFLOW_STATE_VIEW, workflowStateProjection } from '../workflow-state-projection.js';

/**
 * One registered view, with its state type sealed inside.
 * Each projection folds to its own state shape, so a plain table of projections needs a cast.
 * A closure over the type gives the roster registration and a fold without a cast.
 */
export interface RegisteredView {
  readonly id: string;
  /** Register this projection, preserving its state type. */
  registerInto(materializer: ViewMaterializer): void;
  /** Fold a stream to this view's state, as a comparable value. */
  fold(events: readonly WorkflowEvent[]): unknown;
}

function registeredView<T>(id: string, projection: ViewProjection<T>): RegisteredView {
  return {
    id,
    registerInto: (materializer) => materializer.register(id, projection),
    fold: (events) =>
      events.reduce<T>((state, event) => projection.apply(state, event), projection.init()),
  };
}

/**
 * Every view the runtime materializes. Only the workflow-state fold is left, because the event-emission
 * hints of the telemetry middleware read it.
 * The telemetry-dependence differential folds each view twice: once over a full corpus, and once with telemetry dropped.
 * `createMaterializer` registers from this list, so a view cannot reach the runtime without that measurement.
 */
export const REGISTERED_VIEWS: readonly RegisteredView[] = Object.freeze([
  registeredView(WORKFLOW_STATE_VIEW, workflowStateProjection),
]);

/** Builds a materializer with every view in `REGISTERED_VIEWS`. */
function createMaterializer(stateDir: string): ViewMaterializer {
  const snapshotStore = new SnapshotStore(stateDir);
  const materializer = new ViewMaterializer({ snapshotStore });
  for (const view of REGISTERED_VIEWS) {
    view.registerInto(materializer);
  }
  return materializer;
}

let cachedMaterializer: ViewMaterializer | null = null;
let cachedStateDir: string | null = null;

/** @internal Returns the cached materializer for `stateDir`. A different `stateDir` replaces the cache. */
export function getOrCreateMaterializer(stateDir: string): ViewMaterializer {
  if (cachedMaterializer && cachedStateDir === stateDir) {
    return cachedMaterializer;
  }
  cachedMaterializer = createMaterializer(stateDir);
  cachedStateDir = stateDir;
  return cachedMaterializer;
}

/** For testing: reset the singleton materializer cache. */
export function resetMaterializerCache(): void {
  cachedMaterializer = null;
  cachedStateDir = null;
}
