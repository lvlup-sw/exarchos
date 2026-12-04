/**
 * `remit design` reads the design unit store. It appends no event.
 * A unit read names units by reference. A context read gives a task, its requirements and its decisions.
 * A find uses the full-text index of the store. An outline lists the units of a workflow.
 *
 * A current read gives the live units that reach a path. A history read gives each version of a unit. An export gives markdown.
 *
 * The text comes from the store, which prepare folds from the bundle store, so a read needs no docs mount.
 * When the file read is cheaper and the file holds the record bytes, the answer gives the path and digest of the file.
 * A read of units then keeps each unit with no intent part, so the state, the result and the live units stay in the answer.
 * Settle writes no state and no result yet, so each read returns the states that the store holds and a null result.
 * A read that touches a stream whose unit store is not complete names the stream, the capsule version and the reason.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DesignUnitStateV1Schema, type DesignUnitStateV1, type DesignUnitV1 } from '@lvlup-sw/strategos-contracts';
import { contentDigest } from '../../../contract/capsule/capsule-digest.js';
import type { DispatchContext } from '../../../dispatch/core/dispatch.js';
import type { EventStore } from '../../../events/store.js';
import type { ToolResult } from '../../../format.js';
import {
  DESIGN_DEFAULT_BUDGET_TOKENS,
  DESIGN_ECONOMY_BUDGET_TOKENS,
  DESIGN_PARTS,
  DESIGN_READS,
  DesignArgumentsSchema,
  type DesignArguments,
  type DesignExport,
  type DesignFileRead,
  type DesignIncompleteStream,
  type DesignPart,
  type DesignRead,
  type DesignStateChange,
  type DesignUnitHead,
  type DesignUnitVersion,
  type DesignUnitView,
  type DesignResultChange,
} from './read-schema.js';
import { isLiveState, isTerminalState } from './lifecycle.js';
import {
  backfillDesignUnits,
  parseUnitReference,
  readDesignUnit,
  readDesignUnitStore,
  readPreparedDesignRecord,
  type DesignUnitStore,
  type DesignUnitResultEntry,
} from './store.js';


/**
 * `remit design` reads the design unit store. It appends no event.
 * A unit read names units by reference. A context read gives a task, its requirements and its decisions.
 * A find uses the full-text index of the store. An outline lists the units of a workflow.
 *
 * A current read gives the live units that reach a path. A history read gives each version of a unit. An export gives markdown.
 *
 * The text comes from the store, which prepare folds from the bundle store, so a read needs no docs mount.
 * When the file read is cheaper and the file holds the record bytes, the answer gives the path and digest of the file.
 * A read of units then keeps each unit with no intent part, so the state, the result and the live units stay in the answer.
 * Settle folds each batch into the states and the results. A unit view holds the newest result, or null when no settlement reached the unit.
 * A history read holds each result of each version and the actor of each decided deviation.
 * A read that touches a stream whose unit store is not complete names the stream, the capsule version and the reason.
 */


/**
 * `remit design` reads the design unit store. It appends no event.
 * A unit read names units by reference. A context read gives a task, its requirements and its decisions.
 * A find uses the full-text index of the store. An outline lists the units of a workflow.
 *
 * A current read gives the live units that reach a path. A history read gives each version of a unit. An export gives markdown.
 *
 * The text comes from the store, which prepare folds from the bundle store, so a read needs no docs mount.
 * When the file read is cheaper and the file holds the record bytes, the answer gives the path and digest of the file.
 * A read of units then keeps each unit with no intent part, so the state, the result and the live units stay in the answer.
 * Settle writes no state and no result yet, so each read returns the states that the store holds and a null result.
 * A read that touches a stream whose unit store is not complete names the stream, the capsule version and the reason.
 */
/**
 * `remit design` reads the design unit store. It appends no event.
 * A unit read names units by reference. A context read gives a task, its requirements and its decisions.
 * A find uses the full-text index of the store. An outline lists the units of a workflow.
 *
 * A current read gives the live units that reach a path. A history read gives each version of a unit. An export gives markdown.
 *
 * The text comes from the store, which prepare folds from the bundle store, so a read needs no docs mount.
 * When the file read is cheaper and the file holds the record bytes, the answer gives the path and digest of the file.
 * A read of units then keeps each unit with no intent part, so the state, the result and the live units stay in the answer.
 * Settle folds each batch into the states and the results. A unit view holds the newest result, or null when no settlement reached the unit.
 * A history read holds each result of each version and the actor of each decided deviation.
 *
 * A read that touches a stream whose unit store is not complete names the stream, the capsule version and the reason.
 */

/** The number of hits of a find that names no limit. */
const DEFAULT_FIND_LIMIT = 20;

/** One block of an export: the markdown of one unit, with its reference and its digest. */
interface ExportBlock {
  readonly reference: string;
  readonly digest: string;
  readonly markdown: string;
}

/** An item of an answer: a unit, a head, a version or an export block. */
type AnswerItem = DesignUnitView | DesignUnitHead | DesignUnitVersion | ExportBlock;

/**
 * The items of one read before the budget, most relevant first, and the references that named no unit.
 * `as` says how the answer gives the units: as unit views, heads, versions of one unit, or export blocks.
 */
interface Selection {
  readonly read: DesignRead;
  readonly units: readonly DesignUnitV1[];
  readonly as: 'units' | 'heads' | 'versions' | 'export';
  readonly missing?: readonly string[];
  readonly exportKind?: DesignExport;
  readonly title?: string;
  readonly emptyMessage: string;
}

/** A record under this size in bytes is cheaper to read as a file than through any read of its units. */
const SMALL_RECORD_BYTES = 4096;

/** The reads that return the text of units. Only these can point to the file of the record. */
const TEXT_READS: ReadonlySet<DesignRead> = new Set(['unit', 'context', 'current', 'export']);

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

  /** Each stream whose rows the read used: a store that it opened, or a stream that set a state that it read. */
  readonly touched = new Set<string>();

  constructor(private readonly eventStore: EventStore) {}

  of(feature: string): DesignUnitStore {
    this.touched.add(feature);
    let store = this.stores.get(feature);
    if (store === undefined) {
      store = readDesignUnitStore(this.eventStore, feature);
      this.stores.set(feature, store);
    }
    return store;
  }

  /** Each state of one unit in every stream, in the order of time. A later workflow writes `superseded` in its own rows. */
  statesOf(reference: string): DesignUnitStateV1[] {
    const rows = this.eventStore.readDesignUnitStatesOf(reference);
    for (const row of rows) this.touched.add(row.streamId);
    return rows.map(state => DesignUnitStateV1Schema.parse({
      reference: state.reference, state: state.state, timestamp: state.timestamp,
      trigger: { streamId: state.streamId, sequence: state.sequence, eventType: state.eventType },
    }));
  }

  /** The newest state of one unit, or `undefined` when no row set one. */
  stateOf(reference: string): DesignUnitStateV1 | undefined {
    return this.statesOf(reference).at(-1);
  }

  /** Each result of one unit, oldest first. Settle writes the results of a unit in the stream of the unit. */
  resultsOf(unit: DesignUnitV1): DesignUnitResultEntry[] {
    return this.of(unit.feature).results.filter(entry => entry.result.reference === unit.reference);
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
  if (parts.has('result')) view.result = cache.resultsOf(unit).at(-1)?.result ?? null;
  return view;
}

/** One unit as a head: reference, kind, title, digest, newest state and size of its text. */
function headOf(unit: DesignUnitV1, cache: StoreCache): DesignUnitHead {
  return { reference: unit.reference, kind: unit.kind, title: unit.title, digest: unit.digest,
    state: cache.stateOf(unit.reference)?.state ?? null, size: Buffer.byteLength(unit.text, 'utf8') };
}

/** The tokens of the answer outside its items and the list of the units left out: the read, the digest, the message and the budget. */
const ENVELOPE_RESERVE_TOKENS = 512;

/** One unit that the budget left out, with its estimated tokens. */
interface OmittedEntry {
  readonly reference: string;
  readonly tokens: number;
}

/**
 * The items that fit the budget, in their order. An item that does not fit is left out, and a later smaller item can still fit.
 * The list of the units left out counts against the ceiling too, so the answer stays below the response ceiling of dispatch.
 * An item is kept only when the kept items and the entries of each item after it, all left out, fit the ceiling.
 * Each item and each entry costs one more token for its separator.
 */
function fit<T extends AnswerItem>(items: readonly T[], budget: number, ceiling: number): { kept: T[]; omitted: OmittedEntry[]; used: number } {
  const entries = items.map(item => ({ reference: item.reference, tokens: tokensOf(item) }));
  const rest: number[] = new Array<number>(entries.length + 1).fill(0);
  for (let index = entries.length - 1; index >= 0; index -= 1) rest[index] = (rest[index + 1] ?? 0) + tokensOf(entries[index]) + 1;
  const kept: T[] = [];
  const omitted: OmittedEntry[] = [];
  let used = 0;
  let charged = 0;
  items.forEach((item, index) => {
    const entry = entries[index] ?? { reference: item.reference, tokens: tokensOf(item) };
    if (used + entry.tokens <= budget && charged + entry.tokens + 1 + (rest[index + 1] ?? 0) <= ceiling) {
      kept.push(item);
      used += entry.tokens;
      charged += entry.tokens + 1;
    } else {
      omitted.push(entry);
      charged += tokensOf(entry) + 1;
    }
  });
  return { kept, omitted, used };
}

/** The ceiling of the items and the omitted list: the response ceiling less the envelope and the fixed fields of the answer. */
function ceilingOf(fixed: unknown): number {
  return DESIGN_ECONOMY_BUDGET_TOKENS - ENVELOPE_RESERVE_TOKENS - tokensOf(fixed);
}

/** A unit view with no intent part. The file of the record holds the intent, and the ledger parts stay in the answer. */
function withoutIntent(view: DesignUnitView): DesignUnitView {
  const copy = { ...view };
  delete copy.intent;
  return copy;
}

/** The read that the arguments name, or a message that says why they name none or more than one. */
function readOf(args: DesignArguments): DesignRead | string {
  const current = args.current === true;
  const named = [args.id !== undefined, args.taskId !== undefined, args.files !== undefined, args.query !== undefined, current,
    args.history !== undefined, args.export !== undefined].filter(Boolean).length;
  if (named > 1) return 'Name one read: id, taskId, files, query, current, history or export.';
  if (args.path !== undefined && !current) return 'path goes with current: pass current with path.';
  if (current) return args.path === undefined ? 'A current read needs path.' : 'current';
  if (args.history !== undefined) {
    return args.featureId === undefined ? 'history' : 'A history reference names its workflow, so do not give featureId with history.';
  }
  if (args.export !== undefined) return args.featureId === undefined ? 'An export needs featureId.' : 'export';
  if (args.id !== undefined) return args.featureId === undefined ? 'unit' : 'A unit reference names its workflow, so do not give featureId with id.';
  if (args.taskId !== undefined) return args.featureId === undefined ? 'A taskId read needs featureId.' : 'context';
  if (args.files !== undefined) return 'context';
  if (args.query !== undefined) return 'find';
  return args.featureId === undefined
    ? 'Name one read: id, taskId, files, query, current with path, history, export, or featureId alone for an outline.' : 'outline';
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
  return { read: 'unit', as: 'units', units: distinct(units), missing, emptyMessage: 'The store holds no unit that these references name.' };
}

/** The context of one task: the newest design version of the task, its requirements and its decisions. */
function selectTask(feature: string, taskId: string, cache: StoreCache): Selection {
  const store = cache.of(feature);
  let task: DesignUnitV1 | undefined;
  for (const unit of store.units) {
    if (unit.kind === 'task' && unit.id === taskId && (task === undefined || unit.designVersion > task.designVersion)) task = unit;
  }
  return { read: 'context', as: 'units', units: task === undefined ? [] : contextOfTasks(store, [task]),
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
      && !isTerminalState(cache.stateOf(unit.reference)?.state));
    tasks.push(...live);
    context.push(...contextOfTasks(store, live).filter(unit => unit.kind !== 'task'));
  }
  return { read: 'context', as: 'units', units: distinct([...tasks, ...context]), emptyMessage: 'No live task touches these files.' };
}

/** The heads of the units whose title or text holds each term, best match first. */
function selectFind(query: string, feature: string | undefined, limit: number, eventStore: EventStore, cache: StoreCache): Selection {
  const terms = query.split(/\s+/u).filter(term => term.length > 0);
  const units = eventStore.searchDesignUnits(terms, limit, feature)
    .map(hit => cache.of(hit.streamId).units.find(unit => unit.reference === hit.reference))
    .filter((unit): unit is DesignUnitV1 => unit !== undefined);
  return { read: 'find', as: 'heads', units, emptyMessage: `No unit holds the terms '${query}'.` };
}

/** The heads of the units of the newest design version of a workflow, in the order of the design record. */
function selectOutline(feature: string, cache: StoreCache): Selection {
  return { read: 'outline', as: 'heads', units: newestUnits(cache.of(feature)), emptyMessage: `The workflow '${feature}' holds no design unit.` };
}

/** The newest timestamp of a state row of a store, or the empty text for a store with no state. */
function newestTimestamp(store: DesignUnitStore): string {
  let newest = '';
  for (const state of store.states) if (state.timestamp > newest) newest = state.timestamp;
  return newest;
}

/**
 * The current units of a path. A workflow counts when a live task of its newest design version touches a file under the path.
 * The answer holds those tasks, their requirements and their decisions. Each unit is live, so no unit is superseded or revised.
 * The newest workflow comes first, by the newest state row of its store.
 */
function selectCurrent(prefix: string, feature: string | undefined, eventStore: EventStore, cache: StoreCache): Selection {
  const links = eventStore.readDesignUnitLinksUnder('touches', prefix).filter(link => feature === undefined || link.streamId === feature);
  const live = (unit: DesignUnitV1) => isLiveState(cache.stateOf(unit.reference)?.state);
  const groups: { streamId: string; newest: string; units: DesignUnitV1[] }[] = [];
  for (const streamId of [...new Set(links.map(link => link.streamId))]) {
    const store = cache.of(streamId);
    const from = new Set(links.filter(link => link.streamId === streamId).map(link => link.from));
    const tasks = newestUnits(store).filter(unit => unit.kind === 'task' && from.has(unit.reference) && live(unit));
    if (tasks.length > 0) groups.push({ streamId, newest: newestTimestamp(store), units: distinct(contextOfTasks(store, tasks)).filter(live) });
  }
  groups.sort((a, b) => (a.newest === b.newest ? a.streamId.localeCompare(b.streamId) : a.newest > b.newest ? -1 : 1));
  return { read: 'current', as: 'units', units: groups.flatMap(group => group.units),
    emptyMessage: `No live task of a local workflow touches a file under '${prefix}'.` };
}

/** Each version of the unit that a reference names, oldest design version first. The version of the reference does not limit the list. */
function selectHistory(reference: string, cache: StoreCache): Selection {
  const parts = parseUnitReference(reference);
  const units = parts === undefined ? [] : cache.of(parts.feature).units
    .filter(unit => unit.id === parts.id).sort((a, b) => a.designVersion - b.designVersion);
  return { read: 'history', as: 'versions', units, emptyMessage: `The store holds no unit that '${reference}' names.` };
}

/** The units of an export: the decisions, or each unit, of the newest design version of a workflow, in the order of the store. */
function selectExport(feature: string, kind: DesignExport, cache: StoreCache): Selection {
  const units = newestUnits(cache.of(feature)).filter(unit => kind === 'record' || unit.kind === 'decision');
  const title = kind === 'decisions' ? `# Decisions of ${feature}` : `# Design record of ${feature}`;
  const what = kind === 'decisions' ? 'decision' : 'design unit';
  return { read: 'export', as: 'export', units, exportKind: kind, title, emptyMessage: `The workflow '${feature}' holds no ${what}.` };
}

/** The fields of a ledger row that a history read adds to the trigger of a state or a result. */
interface RowFacts {
  agentId?: string;
  source?: string;
  actor?: string;
}

/** The actor of a `deviation.decided` row, or `undefined` for another row. */
function deciderOf(type: string, data: unknown): string | undefined {
  if (type !== 'deviation.decided' || typeof data !== 'object' || data === null || !('actor' in data)) return undefined;
  return typeof data.actor === 'string' ? data.actor : undefined;
}
/** The ledger rows of the store, read one time each. A row gives the agent id, the source and the decider of a state change. */
class LedgerRowCache {
  private readonly rows = new Map<string, RowFacts>();

  constructor(private readonly eventStore: EventStore) {}

  async of(streamId: string, sequence: number): Promise<RowFacts> {
    const key = `${streamId}\u0000${sequence}`;
    let row = this.rows.get(key);
    if (row === undefined) {
      const [event] = await this.eventStore.query(streamId, { sinceSequence: sequence - 1, limit: 1 });
      const actor = event === undefined ? undefined : deciderOf(event.type, event.data);
      row = event?.sequence === sequence
        ? { ...(event.agentId === undefined ? {} : { agentId: event.agentId }), ...(event.source === undefined ? {} : { source: event.source }),
          ...(actor === undefined ? {} : { actor }) }
        : {};
      this.rows.set(key, row);
    }
    return row;
  }
}

/** The person approved the default of a decision or answered it. The agent makes a delegated choice. */
function actorOf(unit: DesignUnitV1): DesignUnitVersion['actor'] {
  if (unit.kind !== 'decision') return undefined;
  return { kind: unit.status === 'delegated' ? 'agent' : 'person', status: unit.status };
}

/**
 * One version of a unit with the parts that the caller asked for, each change of its state and the actor of a decision.
 * With the result part, the version also holds each result that a settlement set.
 */
async function versionOf(unit: DesignUnitV1, cache: StoreCache, ledger: LedgerRowCache, parts: ReadonlySet<DesignPart>): Promise<DesignUnitVersion> {
  const changes: DesignStateChange[] = [];
  for (const state of cache.statesOf(unit.reference)) {
    const row = await ledger.of(state.trigger.streamId, state.trigger.sequence);
    changes.push({ state: state.state, timestamp: state.timestamp, trigger: { ...state.trigger, ...row } });
  }
  const results: DesignResultChange[] = [];
  for (const entry of parts.has('result') ? cache.resultsOf(unit) : []) {
    const row = await ledger.of(entry.trigger.streamId, entry.trigger.sequence);
    results.push({ result: entry.result, timestamp: entry.timestamp, trigger: { ...entry.trigger, ...row } });
  }
  const actor = actorOf(unit);
  return { ...viewOf(unit, cache, parts), designVersion: unit.designVersion, changes,
    ...(parts.has('result') ? { results } : {}), ...(actor === undefined ? {} : { actor }) };
}

/** A bullet list line for each field of a block that has a value. */
function lines(entries: readonly (readonly [string, string | undefined])[]): string {
  return entries.filter((entry): entry is readonly [string, string] => entry[1] !== undefined)
    .map(([label, value]) => `- ${label}: ${value}`).join('\n');
}

/** The markdown of one unit in an export, with its reference, its digest and the state that the store holds. */
function blockOf(unit: DesignUnitV1, cache: StoreCache): ExportBlock {
  const state = cache.stateOf(unit.reference)?.state ?? 'none';
  const tag = `\`${unit.reference}\` (${unit.digest})`;
  let markdown: string;
  if (unit.kind === 'decision') {
    const choice = unit.status === 'answered' ? unit.answer : unit.status === 'approved' ? unit.default : undefined;
    markdown = `### ${unit.id}: ${unit.question}\n\n${lines([
      ['Decision', choice], ['Delegated, with the default', unit.status === 'delegated' ? unit.default : undefined],
      ['Status', unit.status], ['Applies to', unit.appliesTo.map(target => `\`${target}\``).join(', ')],
      ['Round', String(unit.round)], ['State', state], ['Reference', tag],
    ])}`;
  } else {
    const heading = unit.kind === 'task' ? `${unit.id}: ${unit.title}` : unit.title;
    const touches = unit.kind === 'task' && unit.touches.length > 0 ? unit.touches.map(file => `\`${file}\``).join(', ') : undefined;
    markdown = `### ${heading}\n\n${unit.text}\n\n${lines([['Kind', unit.kind], ['Touches', touches], ['State', state], ['Reference', tag]])}`;
  }
  return { reference: unit.reference, digest: unit.digest, markdown };
}

/** The selection of the read that the arguments name. */
function selectionOf(read: DesignRead, args: DesignArguments, prefix: string | undefined, eventStore: EventStore, cache: StoreCache): Selection {
  const feature = args.featureId;
  switch (read) {
    case 'unit': return selectUnits(args.id ?? [], eventStore);
    case 'find': return selectFind(args.query ?? '', feature, args.limit ?? DEFAULT_FIND_LIMIT, eventStore, cache);
    case 'outline': return selectOutline(feature ?? '', cache);
    case 'current': return selectCurrent(prefix ?? '', feature, eventStore, cache);
    case 'history': return selectHistory(args.history ?? '', cache);
    case 'export': return selectExport(feature ?? '', args.export ?? 'decisions', cache);
    case 'context': return args.taskId !== undefined ? selectTask(feature ?? '', args.taskId, cache)
      : selectFiles(args.files ?? [], feature, eventStore, cache);
  }
}

/** The workflows whose store a read opens by name. Their ledger rows are folded first when the store holds none of their rows. */
function namedFeatures(args: DesignArguments): string[] {
  const features = new Set<string>();
  if (args.featureId !== undefined) features.add(args.featureId);
  for (const reference of [...(args.id ?? []), ...(args.history === undefined ? [] : [args.history])]) {
    const feature = parseUnitReference(reference)?.feature;
    if (feature !== undefined) features.add(feature);
  }
  return [...features];
}

/** The longest reason of an incomplete stream in an answer, so that the list stays small against the response ceiling. */
const MAX_REASON_CHARS = 500;

/**
 * True when a read can hold units of any stream: a find, a current read or a context of files with no `featureId`.
 * A stream whose store is not complete can then lack a unit or a link, so the read touches each such stream.
 */
function readsEveryStream(read: DesignRead, args: DesignArguments): boolean {
  if (args.featureId !== undefined) return false;
  return read === 'find' || read === 'current' || (read === 'context' && args.taskId === undefined);
}

/**
 * Each stream that the read touches whose unit store is not complete, with the capsule version and the reason.
 * A read never gives an answer from an incomplete store as a complete answer. A complete store adds nothing.
 */
function incompleteOf(read: DesignRead, args: DesignArguments, cache: StoreCache, eventStore: EventStore): DesignIncompleteStream[] {
  const touched = new Set([...namedFeatures(args), ...cache.touched]);
  const every = readsEveryStream(read, args);
  return eventStore.readIncompleteDesignUnitFolds()
    .filter(fold => every || touched.has(fold.streamId))
    .map(fold => ({ streamId: fold.streamId, capsuleVersion: fold.capsuleVersion ?? null,
      reason: (fold.reason ?? 'The fold of the stream did not read each prepared record.').slice(0, MAX_REASON_CHARS) }));
}

/** The message of an answer that touches a stream whose unit store is not complete. */
function incompleteMessage(incomplete: readonly DesignIncompleteStream[]): string {
  const list = incomplete.map(entry => `'${entry.streamId}'${entry.capsuleVersion === null ? '' : ` (capsule v${entry.capsuleVersion})`}`).join(', ');
  return `The answer is not complete: the unit store of ${list} lacks units of a prepared record that the fold cannot read.`;
}

/** True when a value names a read, not a message that refuses the arguments. */
function isDesignRead(value: string): value is DesignRead {
  return DESIGN_READS.some(read => read === value);
}

/** The sha256 digest of the bytes of a record, as `sha256sum` gives it for the file. */
function recordDigest(bytes: Buffer): string {
  return `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
}

/** The bytes of the file at a record path under the base directory. A path that leaves the base, or no file, gives `undefined`. */
async function fileBytes(base: string, reference: string): Promise<Buffer | undefined> {
  const root = path.resolve(base);
  const target = path.resolve(root, reference);
  const relative = path.relative(root, target);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return undefined;
  try {
    return await readFile(target);
  } catch {
    return undefined;
  }
}

/**
 * The pointer to the file of the record when the file read is cheaper than the answer, or `undefined`.
 * The file read is cheaper for a record under 4 KB, or for an answer of more than half of the bytes of the record.
 * The rule applies only to a read of unit text whose units all come from one design record.
 * A read of units with no intent part gives no units here, so it never points to the file.
 * The file under the base directory must hold the bytes of the record, so a worktree with no docs mount still gets the units.
 */
async function fileReadOf(
  read: DesignRead, units: readonly DesignUnitV1[], answer: unknown, base: string, eventStore: EventStore,
): Promise<DesignFileRead | undefined> {
  if (!TEXT_READS.has(read) || units.length === 0) return undefined;
  const sources = new Set(units.map(unit => `${unit.feature}@${unit.designVersion}`));
  const [first] = units;
  if (sources.size !== 1 || first === undefined) return undefined;
  const record = await readPreparedDesignRecord(eventStore, first.feature, first.designVersion);
  if (record === undefined) return undefined;
  const recordBytes = Buffer.from(record.text, 'utf8');
  const answerBytes = Buffer.byteLength(JSON.stringify(answer), 'utf8');
  const reason = recordBytes.length < SMALL_RECORD_BYTES ? 'small-record'
    : answerBytes * 2 > recordBytes.length ? 'large-answer' : undefined;
  if (reason === undefined) return undefined;
  const digest = recordDigest(recordBytes);
  const onDisk = await fileBytes(base, record.reference);
  if (onDisk === undefined || recordDigest(onDisk) !== digest) return undefined;
  return { path: record.reference, digest, bytes: recordBytes.length, answerBytes, reason };
}

/** The message of an answer that points to the file of the record. */
function fileReadMessage(file: DesignFileRead): string {
  const why = file.reason === 'small-record'
    ? `the record is under ${SMALL_RECORD_BYTES} bytes`
    : `the answer is ${file.answerBytes} bytes, more than half of the ${file.bytes} bytes of the record`;
  return `The file read is cheaper: ${why}. Read ${file.path}, and compare its digest with ${file.digest}.`;
}

/** Runs `design`. It writes no event. */
export async function handleDesign(raw: Record<string, unknown>, ctx: DispatchContext): Promise<ToolResult> {
  const parsed = DesignArgumentsSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error.message);
  const args = parsed.data;
  const named = readOf(args);
  if (!isDesignRead(named)) return invalid(named);
  const references = [...(args.id ?? []), ...(args.history === undefined ? [] : [args.history])];
  const malformed = references.filter(reference => parseUnitReference(reference) === undefined);
  if (malformed.length > 0) return invalid(`Each unit reference is <feature>#<id> or <feature>#<id>@<version>: ${malformed.join(', ')}.`);
  const prefix = args.path === undefined ? undefined : normalPath(args.path);
  if (prefix === '') return invalid('A current path names a file or a directory of the repository.');
  const { eventStore } = ctx;
  try {
    for (const feature of namedFeatures(args)) await backfillDesignUnits(eventStore, feature);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: { code: 'CUSTODY_CORRUPT', message: `The design units cannot be folded from custody: ${message}` } };
  }
  const cache = new StoreCache(eventStore);
  const selection = selectionOf(named, args, prefix, eventStore, cache);
  const parts = new Set<DesignPart>(args.parts ?? DESIGN_PARTS);
  const budget = args.budget ?? DESIGN_DEFAULT_BUDGET_TOKENS;
  const empty = selection.units.length === 0;
  const missing = selection.missing !== undefined && selection.missing.length > 0 ? { missing: [...selection.missing] } : {};
  let body: Record<string, unknown>;
  let used: number;
  let omitted: OmittedEntry[];
  let keptUnits: readonly DesignUnitV1[] = [];
  let keptViews: DesignUnitView[] | undefined;
  const keptOf = (references: readonly { reference: string }[]) => {
    const kept = new Set(references.map(item => item.reference));
    return selection.units.filter(unit => kept.has(unit.reference));
  };
  const blocks = selection.as === 'export' ? selection.units.map(unit => blockOf(unit, cache)) : [];
  const versions: DesignUnitVersion[] = [];
  if (selection.as === 'versions') {
    const ledger = new LedgerRowCache(eventStore);
    for (const unit of selection.units) versions.push(await versionOf(unit, cache, ledger, parts));
  }
  const heads = selection.as === 'heads' ? selection.units.map(unit => headOf(unit, cache)) : [];
  const views = selection.as === 'units' ? selection.units.map(unit => viewOf(unit, cache, parts)) : [];
  const incomplete = incompleteOf(named, args, cache, eventStore);
  const flagged = incomplete.length > 0 ? { incomplete } : {};
  const fixed = { ...missing, ...flagged, ...(incomplete.length > 0 ? { message: incompleteMessage(incomplete) } : {}) };
  if (selection.as === 'export') {
    const fitted = fit(blocks, budget, ceilingOf({ title: selection.title, ...fixed }));
    ({ used, omitted } = fitted);
    keptUnits = keptOf(fitted.kept);
    const markdown = [selection.title ?? '', ...fitted.kept.map(block => block.markdown)].join('\n\n') + '\n';
    body = { export: selection.exportKind, markdown, exported: fitted.kept.map(({ reference, digest }) => ({ reference, digest })) };
  } else if (selection.as === 'versions') {
    const fitted = fit(versions, budget, ceilingOf(fixed));
    ({ used, omitted } = fitted);
    body = { versions: fitted.kept };
  } else if (selection.as === 'heads') {
    const fitted = fit(heads, budget, ceilingOf(fixed));
    ({ used, omitted } = fitted);
    body = { heads: fitted.kept };
  } else {
    const fitted = fit(views, budget, ceilingOf(fixed));
    ({ used, omitted } = fitted);
    keptViews = fitted.kept;
    if (parts.has('intent')) keptUnits = keptOf(fitted.kept);
    body = { units: fitted.kept };
  }
  let fileRead: DesignFileRead | undefined;
  try {
    fileRead = await fileReadOf(named, keptUnits, body, ctx.cwd ?? process.cwd(), eventStore);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { success: false, error: { code: 'CUSTODY_CORRUPT', message: `The design record cannot be read from custody: ${message}` } };
  }
  if (fileRead !== undefined) {
    const units = keptViews?.map(withoutIntent);
    const pointed = units === undefined ? {} : { units };
    const digest = `sha256:${contentDigest({ read: named, fileRead, ...pointed, omitted, ...missing, ...flagged })}`;
    if (args.ifDigest === digest) return { success: true, data: { read: named, digest, unchanged: true, ...flagged } };
    const message = incomplete.length > 0 ? `${incompleteMessage(incomplete)} ${fileReadMessage(fileRead)}` : fileReadMessage(fileRead);
    return { success: true, data: {
      read: named, digest, empty: false, message, fileRead, ...pointed, omitted, ...missing, ...flagged,
      budget: { tokens: budget, used: units === undefined ? 0 : units.reduce((sum, unit) => sum + tokensOf(unit), 0) },
    } };
  }
  const digest = `sha256:${contentDigest({ read: named, ...body, omitted, ...missing, ...flagged })}`;
  if (args.ifDigest === digest) return { success: true, data: { read: named, digest, unchanged: true, ...flagged } };
  const messages = [...(incomplete.length > 0 ? [incompleteMessage(incomplete)] : []), ...(empty ? [selection.emptyMessage] : [])];
  return { success: true, data: {
    read: named, digest, empty, ...(messages.length > 0 ? { message: messages.join(' ') } : {}),
    ...body, omitted, ...missing, ...flagged, budget: { tokens: budget, used },
  } };
}
