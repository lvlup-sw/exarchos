/**
 * The CLI `--follow` loop of `inspect`. `runInspectFollow` tails the raw event stream of one
 * workflow as frames over an event subscription.
 */
import type { WorkflowEvent } from '../events/schemas.js';
import type {
  SubscribeOptions,
  SubscriptionClock,
  SubscriptionFilter,
  SubscriptionHandle,
  SubscriptionListener,
} from '../events/subscriptions.js';
import type { Frame } from '../ndjson/frames.js';

/**
 * The part of the event subscription contract that the follow carrier uses.
 * `EventStore.subscribe` satisfies it. Tests can inject a fixture.
 */
export type FollowSubscribe = (
  filter: SubscriptionFilter,
  onEvent: SubscriptionListener,
  options?: SubscribeOptions,
) => SubscriptionHandle;

/**
 * Default idle-heartbeat interval in milliseconds. It matches the 30s of
 * `event query --follow`, so an HTTP or WebSocket proxy does not close an idle stream.
 */
export const DEFAULT_FOLLOW_HEARTBEAT_MS = 30_000;

export interface InspectFollowOptions {
  /** Event subscription contract (`EventStore.subscribe` in production). */
  readonly subscribe: FollowSubscribe;
  /** Workflow to tail — becomes the subscription filter's `streamId`. */
  readonly featureId: string;
  /**
   * Initial cursor. The subscription delivers events after `fromSequence`. Without it,
   * the subscription delivers only the events committed after registration.
   */
  readonly fromSequence?: number | undefined;
  /** Carrier sink: an NDJSON encoder (CLI) or a task-update pump (MCP). */
  readonly onFrame: (frame: Frame) => void;
  /** Disposal handle — abort disposes the subscription and ends the stream. */
  readonly signal: AbortSignal;
  /** Injected heartbeat clock. A clock with no `scheduleInterval` gives no heartbeat. */
  readonly clock?: SubscriptionClock | undefined;
  /** Idle heartbeat interval (ms). Defaults to {@link DEFAULT_FOLLOW_HEARTBEAT_MS}. */
  readonly heartbeatIntervalMs?: number | undefined;
}

export interface InspectFollowHandle {
  /** Resolves once the stream has ended (signal aborted or {@link dispose}). */
  readonly done: Promise<void>;
  /** True after the subscription is disposed. */
  disposed(): boolean;
  /**
   * Disposes the stream through the same teardown as an abort. It is idempotent.
   * `tasksFollow` calls it on cancel.
   */
  dispose(): void;
}

/**
 * A host-timer clock for the heartbeat. Its interval is not `unref`'d on purpose:
 * the heartbeat holds the CLI process open until an abort.
 */
export function defaultFollowClock(): SubscriptionClock {
  return {
    now: () => Date.now(),
    scheduleInterval: (tick, intervalMs) => {
      const timer = setInterval(tick, intervalMs);
      return () => clearInterval(timer);
    },
  };
}

/**
 * Tails the event stream of one workflow as frames. The initial drain arrives
 * synchronously during `subscribe`, then live events follow. A sequence cursor
 * drops each event at or below the last emitted sequence.
 *
 * The heartbeat takes its schedule and timestamp from the injected clock. It calls
 * the clock methods on the clock object, so a clock can keep state on `this`. A tick
 * after event activity emits nothing, so a heartbeat marks an idle gap. A tick
 * ignores a throw from `onFrame`, because in a timer callback the throw becomes an
 * uncaught process error.
 *
 * Abort and `dispose` share one `end` path. It disposes the subscription, stops the
 * heartbeat, removes the abort listener, and writes an `end` frame.
 */
export function runInspectFollow(opts: InspectFollowOptions): InspectFollowHandle {
  const heartbeatIntervalMs = opts.heartbeatIntervalMs ?? DEFAULT_FOLLOW_HEARTBEAT_MS;

  let lastEmitted = opts.fromSequence ?? 0;
  let ended = false;
  let activitySinceTick = false;
  let cancelHeartbeat: (() => void) | undefined;
  let resolveDone!: () => void;
  const done = new Promise<void>((res) => {
    resolveDone = res;
  });

  const handle = opts.subscribe(
    { streamId: opts.featureId },
    (event: WorkflowEvent) => {
      if (ended) return;
      if (event.sequence <= lastEmitted) return;
      lastEmitted = event.sequence;
      activitySinceTick = true;
      opts.onFrame({ type: 'event', event, sequence: event.sequence });
    },
    opts.fromSequence !== undefined ? { fromSequence: opts.fromSequence } : undefined,
  );

  const clock = opts.clock;
  const now = (): number => (clock ? clock.now() : Date.now());
  if (clock?.scheduleInterval) {
    cancelHeartbeat = clock.scheduleInterval(() => {
      if (ended) return;
      if (activitySinceTick) {
        activitySinceTick = false;
        return;
      }
      try {
        opts.onFrame({ type: 'heartbeat', timestamp: new Date(now()).toISOString() });
      } catch {
      }
    }, heartbeatIntervalMs);
  }

  const onAbort = (): void => end('aborted');

  const end = (reason: string): void => {
    if (ended) return;
    ended = true;
    cancelHeartbeat?.();
    cancelHeartbeat = undefined;
    opts.signal.removeEventListener('abort', onAbort);
    handle.dispose();
    opts.onFrame({ type: 'end', reason });
    resolveDone();
  };

  if (opts.signal.aborted) {
    end('aborted');
  } else {
    opts.signal.addEventListener('abort', onAbort, { once: true });
  }

  return {
    done,
    disposed: () => handle.disposed,
    dispose: () => end('disposed'),
  };
}
