/**
 * What the secondary views take from telemetry.
 *
 * The canonical differential proves only that the canonical fold ignores telemetry. A
 * secondary view can still derive a verdict from a telemetry event. This module declares
 * each such dependence with a kind:
 *
 * - `display`: the view shows, counts, or attributes the value. Nothing gates on it.
 * - `verdict`: the value is an input to a decision that the view computes.
 *
 * The list of `verdict` rows can only shrink. An undeclared dependence fails.
 */

/** How a view's value stands to the telemetry it folds. */
export type DependenceKind = 'display' | 'verdict';

/** One view's declared dependence on the telemetry partition. */
export interface ViewTelemetryDependence {
  readonly kind: DependenceKind;
  /**
   * The state paths that differ when telemetry is dropped, exactly as the differential
   * reports them. A listed path that does not differ is dead cover, and the check names it.
   */
  readonly paths: readonly string[];
  readonly because: string;
}

/**
 * The declared dependences, keyed by view id. The table is empty, because the workflow-state fold is
 * the only view left and it folds independently of telemetry.
 *
 * A view absent from this table must fold independently of telemetry. A view
 * present must differ on exactly these paths. Both directions are asserted, so
 * a new dependence and a stale declaration each fail by name.
 */
export const VIEW_TELEMETRY_DEPENDENCE: Readonly<
  Record<string, ViewTelemetryDependence>
> = Object.freeze({});

/**
 * View state paths that come from the wall clock, not from the events. Two folds of the
 * same corpus disagree on them, so every measurement subtracts them.
 *
 * A reducer that reads the clock is not a left-fold over the log, and replay cannot
 * reproduce it. This list can only SHRINK. A path leaves when an event carries its value.
 */
export const CLOCK_DEPENDENT_VIEW_PATHS: Readonly<Record<string, readonly string[]>> =
  Object.freeze({});

/**
 * Views that read a telemetry type in source but fold independently of it under the
 * corpus of the differential. This is NOT a clean bill.
 *
 * The corpus holds one event of each type with sampled payloads, so its identifiers do
 * not correlate. A handler that resolves an id first finds no match and returns the
 * state unchanged. When the corpus builds the correlation, the view moves to
 * {@link VIEW_TELEMETRY_DEPENDENCE}.
 */
export const CORPUS_BLIND_READERS: Readonly<Record<string, string>> = Object.freeze({});

/**
 * The views whose VERDICT moves when telemetry is dropped. The set derives from
 * {@link VIEW_TELEMETRY_DEPENDENCE}, so no second list can disagree with it.
 */
export const VERDICT_BEARING_VIEWS: ReadonlySet<string> = new Set(
  Object.entries(VIEW_TELEMETRY_DEPENDENCE)
    .filter(([, declared]) => declared.kind === 'verdict')
    .map(([viewId]) => viewId),
);

/**
 * Throws at load when the declarations contradict themselves. A view in both
 * {@link VIEW_TELEMETRY_DEPENDENCE} and {@link CORPUS_BLIND_READERS} makes opposite
 * claims. A row with no paths matches an empty measurement and proves nothing.
 */
export function assertViewDependenceDeclarations(): void {
  const contradictory = Object.keys(VIEW_TELEMETRY_DEPENDENCE).filter(
    (viewId) => viewId in CORPUS_BLIND_READERS,
  );
  if (contradictory.length > 0) {
    throw new Error(
      `view-dependence: ${contradictory.join(', ')} declared BOTH a telemetry ` +
        'dependence and corpus blindness — the two claims are opposites',
    );
  }
  const pathless = Object.entries(VIEW_TELEMETRY_DEPENDENCE)
    .filter(([, declared]) => declared.paths.length === 0)
    .map(([viewId]) => viewId);
  if (pathless.length > 0) {
    throw new Error(
      `view-dependence: ${pathless.join(', ')} declared a dependence on no paths — ` +
        'an empty declaration matches an empty measurement and proves nothing',
    );
  }
}

assertViewDependenceDeclarations();
