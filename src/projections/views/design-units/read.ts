/**
 * `remit design` reads the design unit store. It appends no event.
 * A unit read names units by reference. A context read gives a task, its requirements and its decisions.
 * A find uses the full-text index of the store. An outline lists the units of a workflow.
 *
 * The text comes from the store, which prepare folds from the bundle store, so a read needs no docs mount.
 * Settle writes no result yet, so the result part of each unit is null.
 */
import { DesignUnitStateV1Schema, type DesignUnitStateV1, type DesignUnitV1 } from '@lvlup-sw/strategos-contracts';
import { contentDigest } from '../../../contract/capsule/capsule-digest.js';
import type { DispatchContext } from '../../../dispatch/core/dispatch.js';
import type { EventStore } from '../../../events/store.js';
import type { ToolResult } from '../../../format.js';
import {
  DESIGN_DEFAULT_BUDGET_TOKENS,
  DESIGN_PARTS,
  DesignArgumentsSchema,
  type DesignArguments,
  type DesignPart,
  type DesignRead,
  type DesignUnitHead,
  type DesignUnitView,
} from './read-schema.js';
import {
  backfillDesignUnits,
  parseUnitReference,
  readDesignUnit,
  readDesignUnitStore,
  type DesignUnitStore,
} from './store.js';

/** The number of hits of a find that names no limit. */
const DEFAULT_FIND_LIMIT = 20;

/** The states of a unit that is no longer live. */
const NOT_LIVE: ReadonlySet<string> = new Set(['revised', 'superseded']);

/** An item of an answer: a unit or a head. */
type AnswerItem = DesignUnitView | DesignUnitHead;

/** The items of one read before the budget, most relevant first, and the references that named no unit. */
interface Selection {
  readonly read: DesignRead;
  readonly units?: readonly DesignUnitV1[];
  readonly heads?: readonly DesignUnitV1[];
  readonly missing?: readonly string[];
  readonly emptyMessage: string;
}

/** A refusal of the input. */
function invalid(message: string): ToolResult {
  return { success: false, error: { code: 'INVALID_INPUT', message } };
}

/** The estimated tokens of a value, as the response economy of dispatch counts them: a quarter of the bytes of its JSON. */
function tokensOf(value: unknown): number {
  return Math.ceil(Buffer.byteLength(JSON.stringify(value), 'utf8') / 4);
}

/** The stores of the streams that one read opens, each read once. */
class StoreCache {
  private readonly stores = new Map<string, DesignUnitStore>();

  constructor(private readonly eventStore: EventStore) {}

  of(feature: string): DesignUnitStore {
    let store = this.stores.get(feature);
    if (store === undefined) {
      store = readDesignUnitStore(this.eventStore, feature);
      this.stores.set(feature, store);
    }
    return store;
  }

  /** Each state of one unit in every stream, in the order of time. A later workflow writes `superseded` in its own rows. */
  statesOf(reference: string): DesignUnitStateV1[] {
    return this.eventStore.readDesignUnitStatesOf(reference).map(state => DesignUnitStateV1Schema.parse({
      reference: state.reference, state: state.state, timestamp: state.timestamp,
      trigger: { streamId: state.streamId, sequence: state.sequence, eventType: state.eventType },
    }));
  }

  /** The newest state of one unit, or `undefined` when no row set one. */
  stateOf(reference: string): DesignUnitStateV1 | undefined {
    return this.statesOf(reference).at(-1);
  }
}

/** The newest design version of a store, or `undefined` for a store with no unit. */
function newestVersion(store: DesignUnitStore): number | undefined {
  let newest: number | undefined;
  for (const unit of store.units) if (newest === undefined || unit.designVersion > newest) newest = unit.designVersion;
  return newest;
}

/** The units of the newest design version of a store, in the stored order. */
function newestUnits(store: DesignUnitStore): DesignUnitV1[] {
  const newest = newestVersion(store);
  return store.units.filter(unit => unit.designVersion === newest);
}

/** The references that a unit links to with one kind of link. */
function linkedFrom(store: DesignUnitStore, kind: string, from: string): string[] {
  return store.links.filter(link => link.kind === kind && link.from === from).map(link => link.to);
}

/** The decisions that reach a unit. A decision reaches the unit that it applies to. For a task, it also reaches from a requirement that the task implements. */
function decisionsOf(store: DesignUnitStore, unit: DesignUnitV1): DesignUnitV1[] {
  if (unit.kind === 'decision') return [];
  const targets = new Set([unit.reference, ...(unit.kind === 'task' ? linkedFrom(store, 'implements', unit.reference) : [])]);
  const reaching = new Set(store.links.filter(link => link.kind === 'appliesTo' && targets.has(link.to)).map(link => link.from));
  return store.units.filter(entry => entry.kind === 'decision' && reaching.has(entry.reference));
}

/** The units that a task needs, in the order task, requirements, decisions. No other task is in the list. */
function contextOfTasks(store: DesignUnitStore, tasks: readonly DesignUnitV1[]): DesignUnitV1[] {
  const byReference = new Map(store.units.map(unit => [unit.reference, unit]));
  const requirements = tasks.flatMap(task => linkedFrom(store, 'implements', task.reference))
    .map(reference => byReference.get(reference)).filter((unit): unit is DesignUnitV1 => unit !== undefined);
  const decisions = tasks.flatMap(task => decisionsOf(store, task));
  return [...tasks, ...requirements, ...decisions];
}

/** The list with each reference one time, in the order of its first entry. */
function distinct(units: readonly DesignUnitV1[]): DesignUnitV1[] {
  const seen = new Set<string>();
  return units.filter(unit => (seen.has(unit.reference) ? false : (seen.add(unit.reference), true)));
}

/** The fields of a unit that its head holds or that its reference names. The intent part holds each other field. */
const HEAD_FIELDS: readonly string[] = ['reference', 'kind', 'title', 'digest', 'feature', 'id', 'designVersion'];

/** One unit with the parts that the caller asked for. */
function viewOf(unit: DesignUnitV1, cache: StoreCache, parts: ReadonlySet<DesignPart>): DesignUnitView {
  const { reference, kind, title, digest, feature } = unit;
  const intent = Object.fromEntries(Object.entries(unit).filter(([key]) => !HEAD_FIELDS.includes(key)));
  const view: DesignUnitView = { reference, kind, title, digest, size: Buffer.byteLength(unit.text, 'utf8') };
  if (parts.has('intent')) view.intent = intent;
  if (parts.has('decisions')) {
    view.decisions = decisionsOf(cache.of(feature), unit)
      .map(decision => ({ reference: decision.reference, status: decision.kind === 'decision' ? decision.status : 'unknown' }));
  }
  if (parts.has('state')) {
    const state = cache.stateOf(reference);
    view.state = state === undefined ? null : { state: state.state, timestamp: state.timestamp, trigger: state.trigger };
  }
  if (parts.has('result')) view.result = null;
  return view;
}

/** One unit as a head: reference, kind, title, digest, newest state and size of its text. */
function headOf(unit: DesignUnitV1, cache: StoreCache): DesignUnitHead {
  return { reference: unit.reference, kind: unit.kind, title: unit.title, digest: unit.digest,
    state: cache.stateOf(unit.reference)?.state ?? null, size: Buffer.byteLength(unit.text, 'utf8') };
}

/** The items that fit the budget, in their order. An item that does not fit is left out, and a later smaller item can still fit. */
function fit(items: readonly AnswerItem[], budget: number): { kept: AnswerItem[]; omitted: { reference: string; tokens: number }[]; used: number } {
  const kept: AnswerItem[] = [];
  const omitted: { reference: string; tokens: number }[] = [];
  let used = 0;
  for (const item of items) {
    const tokens = tokensOf(item);
    if (used + tokens <= budget) {
      kept.push(item);
      used += tokens;
    } else {
      omitted.push({ reference: item.reference, tokens });
    }
  }
  return { kept, omitted, used };
}

/** The read that the arguments name, or a message that says why they name none or more than one. */
function readOf(args: DesignArguments): DesignRead | string {
  const named = [args.id !== undefined, args.taskId !== undefined, args.files !== undefined, args.query !== undefined].filter(Boolean).length;
  if (named > 1) return 'Name one read: id, taskId, files or query.';
  if (args.id !== undefined) return args.featureId === undefined ? 'unit' : 'A unit reference names its workflow, so do not give featureId with id.';
  if (args.taskId !== undefined) return args.featureId === undefined ? 'A taskId read needs featureId.' : 'context';
  if (args.files !== undefined) return 'context';
  if (args.query !== undefined) return 'find';
  return args.featureId === undefined ? 'Name one read: id, taskId, files, query, or featureId alone for an outline.' : 'outline';
}

/** The units of a unit read, and each reference that names no unit. */
function selectUnits(ids: readonly string[], eventStore: EventStore): Selection {
  const units: DesignUnitV1[] = [];
  const missing: string[] = [];
  for (const reference of ids) {
    const record = readDesignUnit(eventStore, reference);
    if (record === undefined) missing.push(reference);
    else units.push(record.unit);
  }
  return { read: 'unit', units: distinct(units), missing, emptyMessage: 'The store holds no unit that these references name.' };
}

/** The context of one task: the newest design version of the task, its requirements and its decisions. */
function selectTask(feature: string, taskId: string, cache: StoreCache): Selection {
  const store = cache.of(feature);
  let task: DesignUnitV1 | undefined;
  for (const unit of store.units) {
    if (unit.kind === 'task' && unit.id === taskId && (task === undefined || unit.designVersion > task.designVersion)) task = unit;
  }
  return { read: 'context', units: task === undefined ? [] : contextOfTasks(store, [task]),
    emptyMessage: `The workflow '${feature}' holds no task '${taskId}'.` };
}

/** A repository path in the form that a task of the plan writes: no leading `./`. */
function normalPath(file: string): string {
  return file.replace(/^(\.\/)+/u, '');
}

/** The context of files: each live task of the newest design version that touches one of them, with its requirements and decisions. */
function selectFiles(files: readonly string[], feature: string | undefined, eventStore: EventStore, cache: StoreCache): Selection {
  const links = eventStore.readDesignUnitLinksTo('touches', [...new Set(files.map(normalPath))])
    .filter(link => feature === undefined || link.streamId === feature);
  const tasks: DesignUnitV1[] = [];
  const context: DesignUnitV1[] = [];
  for (const streamId of [...new Set(links.map(link => link.streamId))]) {
    const store = cache.of(streamId);
    const from = new Set(links.filter(link => link.streamId === streamId).map(link => link.from));
    const live = newestUnits(store).filter(unit => unit.kind === 'task' && from.has(unit.reference)
      && !NOT_LIVE.has(cache.stateOf(unit.reference)?.state ?? ''));
    tasks.push(...live);
    context.push(...contextOfTasks(store, live).filter(unit => unit.kind !== 'task'));
  }
  return { read: 'context', units: distinct([...tasks, ...context]), emptyMessage: 'No live task touches these files.' };
}

/** The heads of the units whose title or text holds each term, best match first. */
function selectFind(query: string, feature: string | undefined, limit: number, eventStore: EventStore, cache: StoreCache): Selection {
  const terms = query.split(/\s+/u).filter(term => term.length > 0);
  const heads = eventStore.searchDesignUnits(terms, limit, feature)
    .map(hit => cache.of(hit.streamId).units.find(unit => unit.reference === hit.reference))
    .filter((unit): unit is DesignUnitV1 => unit !== undefined);
  return { read: 'find', heads, emptyMessage: `No unit holds the terms '${query}'.` };
}

/** The heads of the units of the newest design version of a workflow, in the order of the design record. */
function selectOutline(feature: string, cache: StoreCache): Selection {
  return { read: 'outline', heads: newestUnits(cache.of(feature)), emptyMessage: `The workflow '${feature}' holds no design unit.` };
}

/** The workflows whose store a read opens by name. Their ledger rows are folded first when the store holds none of their rows. */
function namedFeatures(args: DesignArguments): string[] {
  const features = new Set<string>();
  if (args.featureId !== undefined) features.add(args.featureId);
  for (const reference of args.id ?? []) {
    const feature = parseUnitReference(reference)?.feature;
    if (feature !== undefined) features.add(feature);
  }
  return [...features];
}

/** Runs `design`. It writes no event. */
export async function handleDesign(raw: Record<string, unknown>, ctx: DispatchContext): Promise<ToolResult> {
  const parsed = DesignArgumentsSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error.message);
  const args = parsed.data;
  const read = readOf(args);
  if (!(read === 'unit' || read === 'context' || read === 'find' || read === 'outline')) return invalid(read);
  const malformed = (args.id ?? []).filter(reference => parseUnitReference(reference) === undefined);
  if (malformed.length > 0) return invalid(`Each unit reference is <feature>#<id> or <feature>#<id>@<version>: ${malformed.join(', ')}.`);
  const { eventStore } = ctx;
  try {
    for (const feature of namedFeatures(args)) await backfillDesignUnits(eventStore, feature);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: { code: 'CUSTODY_CORRUPT', message: `The design units cannot be folded from custody: ${message}` } };
  }
  const cache = new StoreCache(eventStore);
  const feature = args.featureId;
  const selection = read === 'unit' ? selectUnits(args.id ?? [], eventStore)
    : read === 'find' ? selectFind(args.query ?? '', feature, args.limit ?? DEFAULT_FIND_LIMIT, eventStore, cache)
      : read === 'outline' ? selectOutline(feature ?? '', cache)
        : args.taskId !== undefined ? selectTask(feature ?? '', args.taskId, cache)
          : selectFiles(args.files ?? [], feature, eventStore, cache);
  const parts = new Set<DesignPart>(args.parts ?? DESIGN_PARTS);
  const items: AnswerItem[] = selection.heads !== undefined
    ? selection.heads.map(unit => headOf(unit, cache))
    : (selection.units ?? []).map(unit => viewOf(unit, cache, parts));
  const budget = args.budget ?? DESIGN_DEFAULT_BUDGET_TOKENS;
  const { kept, omitted, used } = fit(items, budget);
  const key = selection.heads !== undefined ? 'heads' : 'units';
  const missing = selection.missing !== undefined && selection.missing.length > 0 ? { missing: [...selection.missing] } : {};
  const digest = `sha256:${contentDigest({ read, [key]: kept, omitted, ...missing })}`;
  if (args.ifDigest === digest) return { success: true, data: { read, digest, unchanged: true } };
  const empty = items.length === 0;
  return { success: true, data: {
    read, digest, empty, ...(empty ? { message: selection.emptyMessage } : {}),
    [key]: kept, omitted, ...missing, budget: { tokens: budget, used },
  } };
}
