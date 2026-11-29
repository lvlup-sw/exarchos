// Turns located call sites and recorded path judgements into the call-shape census.
// For each workflow, the census counts the Exarchos calls that the skills of the
// workflow prescribe up to the authority boundary of the workflow. It also records
// the exception paths, the reads beside the two verbs and the harness calls.
//
// The census reports an error, not a smaller number, in each of these cases,
// because each case can otherwise read as a true count:
// - a judgement whose anchor does not resolve
// - a counted call that the registry does not serve
// - a located call that no judgement accounts for
// - a workflow whose normal path holds no Exarchos call
// - an Exarchos call in an authoring skill, or a runbook fetch anywhere

import { createHash } from 'node:crypto';
import {
  extractSites,
  locateNeedle,
  namedReferenceFiles,
  type RegistrySnapshot,
  type Site,
  type SitePattern,
  type SiteStatus,
} from './extract.js';

export type Multiplicity = 'once' | 'perTask' | 'perPr' | 'perPage';

export interface Cite {
  readonly source: string;
  readonly needle: string;
}

/** A call site, named by its call and by text unique in the file that lies on the site's lines. */
export interface SiteRef {
  readonly source: string;
  readonly call: string;
  readonly at: string;
}

interface StepNotes {
  readonly track?: string;
  readonly why?: string;
  /** Set when the judgement records something the source gets wrong, not just a reading of it. */
  readonly flag?: string;
}

export interface SiteStep extends StepNotes {
  readonly kind: 'site';
  readonly ref: SiteRef;
  readonly per?: Multiplicity;
}

/** A call the prose prescribes by name only, with no call syntax to locate. */
export interface MentionStep extends StepNotes {
  readonly kind: 'mention';
  readonly call: string;
  readonly cite: Cite;
  readonly per?: Multiplicity;
  readonly why: string;
}

export type Step = SiteStep | MentionStep;

export interface ExceptionModel {
  readonly id: string;
  readonly label: string;
  readonly trigger: Cite;
  /** The normal path runs up to and including this call first. A null value runs all of the normal path. */
  readonly through: string | null;
  readonly extra: readonly Step[];
  /** The branch starts the workflow again, so the whole normal path runs again after `extra`. */
  readonly reentersNormalPath: boolean;
  readonly bound?: { readonly max: number; readonly cite: Cite };
  readonly why: string;
}

export type ExclusionKind =
  | 'restatement'
  | 'beyond-boundary'
  | 'other-phase'
  | 'alternate-mode'
  | 'stale-unregistered';

export interface Exclusion {
  readonly ref: SiteRef;
  readonly kind: ExclusionKind;
  readonly why: string;
  readonly flag?: string;
}

/**
 * One workflow type: the skills that it reads, the boundary where Exarchos stops judging it, and its paths.
 * A step can name a site of any skill of the model, so one workflow spans its design, delivery, review and synthesis skills.
 */
export interface WorkflowModel {
  readonly id: string;
  readonly skills: readonly string[];
  readonly boundary: { readonly label: string; readonly cite: Cite };
  readonly normal: readonly Step[];
  readonly tracks?: readonly string[];
  readonly exceptions: readonly ExceptionModel[];
  /** Calls prescribed only under a condition that is on neither path, such as a recovery read. */
  readonly conditional: readonly Step[];
  readonly excluded: readonly Exclusion[];
}

export interface CensusModel {
  /** Source key to repo-relative path. Every located site in these files must be accounted for. */
  readonly sources: Readonly<Record<string, string>>;
  /** The source keys of the authoring skills. They hold no Exarchos call, so they can hold no site at all. */
  readonly authoring: readonly string[];
  readonly workflows: readonly WorkflowModel[];
}

export interface CensusInputs {
  /** Repo-relative path to contents, for every model source. */
  readonly pinnedFiles: Readonly<Record<string, string>>;
  readonly registry: RegistrySnapshot;
  readonly registrySource: string;
  readonly contractLockSource: string;
  readonly actionIdRegistryDigest: string | null;
}

export type CallRole = 'work' | 'describe' | 'runbook-fetch' | 'native';

export interface CallEntry {
  readonly call: string;
  readonly role: CallRole;
  readonly per: Multiplicity;
  readonly source: string;
  readonly line: number | null;
  readonly via: string;
}

export interface Tally {
  readonly fixed: number;
  readonly perTask: number;
  readonly perPr: number;
  readonly perPage?: number;
  readonly formula: string;
  /** The count with every loop variable set to 1. */
  readonly atUnit: number;
}

export interface PathTally {
  readonly exarchos: Tally;
  readonly describe: Tally;
  readonly native: Tally;
}

interface Location {
  readonly source: string;
  readonly line: number | null;
}

export interface ExceptionView {
  readonly id: string;
  readonly label: string;
  readonly trigger: Location;
  readonly through: string | null;
  readonly reentersNormalPath: boolean;
  readonly bound: (Location & { readonly max: number }) | null;
  readonly extraCalls: readonly CallEntry[];
  readonly counts: PathTally;
}

export interface ExclusionView extends Location {
  readonly call: string;
  readonly kind: ExclusionKind;
  readonly why: string;
}

export interface WorkflowView {
  readonly id: string;
  readonly skills: readonly string[];
  readonly boundary: Location & { readonly label: string };
  readonly normal: { readonly calls: readonly CallEntry[]; readonly counts: PathTally };
  readonly tracks?: Readonly<Record<string, WorkflowView['normal']>>;
  readonly exceptions: readonly ExceptionView[];
  readonly conditional: readonly CallEntry[];
  readonly excluded: readonly ExclusionView[];
}

export interface SiteView {
  readonly line: number;
  readonly endLine: number;
  readonly call: string;
  readonly pattern: SitePattern;
  readonly status: SiteStatus;
  readonly dispositions: readonly string[];
}

export interface Judgement {
  readonly workflow: string;
  readonly path: string;
  readonly kind: string;
  readonly subject: string;
  readonly decision: string;
  readonly source: string;
  readonly line: number | null;
  readonly flag: string | null;
}

export interface SummaryRow {
  readonly workflow: string;
  readonly endsAt: string;
  readonly normalExarchos: string;
  readonly normalExarchosAtUnit: number;
  readonly exceptions: readonly { readonly id: string; readonly exarchos: string; readonly atUnit: number }[];
  readonly describe: string;
  readonly conditionalReads: number;
  readonly native: string;
  readonly trackNative?: Readonly<Record<string, string>>;
}

export interface CallShapeCensus {
  readonly census: 'static-call-shape';
  readonly evidenceClass: 'hypothesis-baseline';
  readonly caveat: string;
  readonly method: readonly string[];
  readonly loops: Readonly<Record<string, string>>;
  readonly summary: readonly SummaryRow[];
  readonly pins: {
    readonly inputs: readonly { readonly file: string; readonly sha256: string }[];
    readonly registry: {
      readonly file: string;
      readonly tools: number;
      readonly visibleTools: number;
      readonly actions: number;
      readonly actionIdsSha256: string;
    };
    readonly contractAuthority: { readonly file: string; readonly actionIdRegistryDigest: string | null };
  };
  readonly workflows: readonly WorkflowView[];
  readonly sites: Readonly<Record<string, readonly SiteView[]>>;
  readonly judgements: readonly Judgement[];
  readonly findings: {
    readonly unregisteredSites: readonly (Location & {
      readonly call: string;
      readonly status: SiteStatus;
      readonly dispositions: readonly string[];
    })[];
    readonly flagged: readonly (Location & { readonly workflow: string; readonly subject: string; readonly flag: string })[];
  };
  readonly scope: {
    readonly counted: string;
    readonly lowerBound: string;
    readonly unreadReferences: readonly { readonly skill: string; readonly named: readonly string[] }[];
  };
}

const CAVEAT =
  'Source-derived: this counts the calls the canonical skills PRESCRIBE for each workflow, not the calls agents were observed to make. ' +
  'It is a hypothesis baseline, not production evidence. The observed half, replayed from real transcripts, is not part of this file.';

const METHOD: readonly string[] = [
  'Call sites are located by spelling, never hand-listed: CLI verbs after the EXARCHOS_CLI placeholder, call expressions, backtick spans naming a tool and a verb, a tool beside an action key, bare action keys resolved to the one tool that serves the name, harness-call placeholders, and fenced shell blocks.',
  'Tool names and the action roster come from the registry snapshot. A counted call the roster does not serve is refused, not counted.',
  'The unit is the workflow. One workflow model reads every skill that its path passes through, and each step names a site of one of those skills.',
  'Which path a located site belongs to is a recorded judgement anchored to text in its source. Every located site must be placed on a path or excluded with a reason, so a new call cannot be silently ignored and a removed one cannot silently count as zero.',
  'Where the prose names a loop, a call is counted per task, pull request, or capsule page and reported as a formula. Where it names none, the call is counted once.',
  'Exception paths count only the calls their branch names. Re-runs the prose does not name are not counted, so exception counts are lower bounds.',
  'describe calls are Exarchos calls, counted apart from work calls. Harness calls are counted apart and are in no Exarchos total. An authoring skill holds no Exarchos call, and no skill fetches a runbook.',
];

const LOOPS: Readonly<Record<string, string>> = {
  tasks: 'tasks dispatched in one workflow',
  prs: 'pull requests in one synthesized stack',
  pages: 'pages read for a capped capsule receipt',
  atUnit: 'every loop variable set to 1',
};

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** The role of a call. The observed counter reads historical transcripts with the same roles, so the two totals agree on a role. */
export function roleOf(call: string): CallRole {
  if (call.startsWith('native:')) return 'native';
  if (call.endsWith('.describe') || call === 'exarchos_view.inspect') return 'describe';
  if (call === 'exarchos_orchestrate.runbook') return 'runbook-fetch';
  return 'work';
}

function formulaOf(fixed: number, perTask: number, perPr: number, perPage: number): string {
  const terms: string[] = [];
  if (fixed > 0) terms.push(String(fixed));
  if (perTask > 0) terms.push(`${perTask}*tasks`);
  if (perPr > 0) terms.push(`${perPr}*prs`);
  if (perPage > 0) terms.push(`${perPage}*pages`);
  return terms.length === 0 ? '0' : terms.join(' + ');
}

function tally(calls: readonly CallEntry[], role: CallRole): Tally {
  let fixed = 0;
  let perTask = 0;
  let perPr = 0;
  let perPage = 0;
  for (const call of calls) {
    if (call.role !== role) continue;
    if (call.per === 'once') fixed += 1;
    else if (call.per === 'perTask') perTask += 1;
    else if (call.per === 'perPr') perPr += 1;
    else perPage += 1;
  }
  return {
    fixed, perTask, perPr,
    ...(perPage > 0 ? { perPage } : {}),
    formula: formulaOf(fixed, perTask, perPr, perPage),
    atUnit: fixed + perTask + perPr + perPage,
  };
}

function tallyPath(calls: readonly CallEntry[]): PathTally {
  return { exarchos: tally(calls, 'work'), describe: tally(calls, 'describe'), native: tally(calls, 'native') };
}

/**
 * Builds the census and the list of errors that make its counts untrustworthy.
 * A registry snapshot whose sorted roster digest differs from the contract lock is an error.
 * Each normal path must hold a call that the extractor located, because prose mentions resolve without the extractor.
 * An exception `through` call that occurs more than once on the normal path is an error, because the branch point is then not clear.
 */
export function buildCallShapeCensus(
  inputs: CensusInputs,
  model: CensusModel,
): { readonly census: CallShapeCensus; readonly errors: readonly string[] } {
  const errors: string[] = [];
  const fail = (message: string): void => {
    if (!errors.includes(message)) errors.push(message);
  };
  const { registry } = inputs;

  const actionIds = registry.tools.flatMap((tool) => tool.actions.map((action) => `${tool.name}.${action}`)).sort();
  if (actionIds.length !== registry.counts.actions) {
    fail(`REGISTRY_COUNT_MISMATCH: the snapshot counts ${registry.counts.actions} actions but lists ${actionIds.length}`);
  }
  const registered = new Set(actionIds);
  const rosterDigest = sha256(actionIds.join('\n'));
  if (inputs.actionIdRegistryDigest !== null && inputs.actionIdRegistryDigest !== `sha256:${rosterDigest}`) {
    fail(
      `REGISTRY_DIVERGES_FROM_CONTRACT_LOCK: ${inputs.registrySource} rosters sha256:${rosterDigest} but ${inputs.contractLockSource} pins ${inputs.actionIdRegistryDigest}`,
    );
  }

  const texts = new Map<string, string>();
  const sitesBySource = new Map<string, readonly Site[]>();
  const dispositions = new Map<string, Set<string>>();
  const fileOf = (key: string): string => model.sources[key] ?? key;
  const authoring = new Set(model.authoring);

  for (const key of authoring) {
    if (model.sources[key] === undefined) fail(`UNKNOWN_SOURCE authoring: ${key}`);
  }
  for (const [key, file] of Object.entries(model.sources)) {
    const text = inputs.pinnedFiles[file];
    if (text === undefined) {
      fail(`MISSING_SOURCE ${key}: ${file} is not among the pinned inputs`);
      continue;
    }
    texts.set(key, text);
    const sites = extractSites(text, registry);
    if (authoring.has(key)) {
      if (sites.some((site) => site.status !== 'harness')) fail(`AUTHORING_EXARCHOS_CALL ${key}: authoring must use only harness calls`);
    } else if (sites.length === 0) {
      fail(`EMPTY_SOURCE ${file}: the extractor located no call sites`);
    }
    for (const site of sites) {
      if (roleOf(site.call) === 'runbook-fetch') fail(`RUNBOOK_FETCH ${file}:${site.line}: no skill fetches a runbook`);
    }
    sitesBySource.set(key, sites);
  }

  const locate = (cite: Cite, context: string, code: string): Location => {
    const text = texts.get(cite.source);
    if (text === undefined) {
      fail(`UNKNOWN_SOURCE ${context}: ${cite.source}`);
      return { source: fileOf(cite.source), line: null };
    }
    const hit = locateNeedle(text, cite.needle);
    if ('error' in hit) {
      fail(`${code} ${context} in ${fileOf(cite.source)}: ${hit.error}`);
      return { source: fileOf(cite.source), line: null };
    }
    return { source: fileOf(cite.source), line: hit.line };
  };

  const resolveSite = (ref: SiteRef, label: string): Site | null => {
    const where = locate({ source: ref.source, needle: ref.at }, `${label} ${ref.call}`, 'UNRESOLVED_SITE_REF');
    const sites = sitesBySource.get(ref.source);
    const line = where.line;
    if (sites === undefined || line === null) return null;
    const matches = sites.flatMap((site, index) =>
      site.call === ref.call && site.line <= line && line <= site.endLine ? [index] : [],
    );
    const [index] = matches;
    const site = index === undefined ? undefined : sites[index];
    if (matches.length !== 1 || index === undefined || site === undefined) {
      fail(
        `UNRESOLVED_SITE_REF ${label}: ${fileOf(ref.source)}:${line} holds ${matches.length} ${ref.call} call sites, expected exactly one`,
      );
      return null;
    }
    const key = `${ref.source}#${index}`;
    const labels = dispositions.get(key) ?? new Set<string>();
    labels.add(label);
    dispositions.set(key, labels);
    return site;
  };

  const expand = (step: Step, label: string): CallEntry[] => {
    const per = step.per ?? 'once';
    if (step.kind === 'site') {
      const site = resolveSite(step.ref, label);
      if (site === null) return [];
      const source = fileOf(step.ref.source);
      if (site.status !== 'registered' && site.status !== 'harness') {
        fail(`UNREGISTERED_STEP ${label}: ${source}:${site.line} ${site.call} is ${site.status} and cannot be counted`);
      }
      return [{ call: site.call, role: roleOf(site.call), per, source, line: site.line, via: 'site' }];
    }
    const at = locate(step.cite, `${label} ${step.call}`, 'UNRESOLVED_CITE');
    if (!step.call.startsWith('native:') && !registered.has(step.call)) {
      fail(`UNREGISTERED_STEP ${label}: the mentioned call ${step.call} is not a registered action`);
    }
    return [{ call: step.call, role: roleOf(step.call), per, source: at.source, line: at.line, via: 'mention' }];
  };

  const judgements: Judgement[] = [];
  const judgeStep = (workflow: string, pathName: string, step: Step): void => {
    const per = step.per ?? 'once';
    if (step.why === undefined && step.flag === undefined && per === 'once') return;
    const subject = step.kind === 'site' ? step.ref.call : step.call;
    const at = step.kind === 'site'
      ? locate({ source: step.ref.source, needle: step.ref.at }, `${workflow}:${pathName}`, 'UNRESOLVED_SITE_REF')
      : locate(step.cite, `${workflow}:${pathName}`, 'UNRESOLVED_CITE');
    const decision = [step.why, per === 'once' ? undefined : `counted ${per}`]
      .filter((part): part is string => part !== undefined)
      .join('; ');
    judgements.push({ workflow, path: pathName, kind: step.kind, subject, decision, source: at.source, line: at.line, flag: step.flag ?? null });
  };

  const workflows: WorkflowView[] = model.workflows.map((workflow) => {
    for (const skill of workflow.skills) {
      if (model.sources[skill] === undefined) fail(`UNKNOWN_SOURCE ${workflow.id}: ${skill}`);
    }
    const normalParts = workflow.normal.map((step) => ({
      track: step.track,
      calls: expand(step, `${workflow.id}:normal${step.track === undefined ? '' : `:${step.track}`}`),
    }));
    const callsFor = (track?: string): CallEntry[] =>
      normalParts.flatMap((part) => part.track === undefined || part.track === track ? part.calls : []);
    const normalCalls = callsFor();
    const normalCounts = tallyPath(normalCalls);
    const tracks = workflow.tracks === undefined ? undefined : Object.fromEntries(workflow.tracks.map((track) => {
      const calls = callsFor(track);
      return [track, { calls, counts: tallyPath(calls) }];
    }));
    if (normalCounts.exarchos.atUnit === 0) {
      fail(
        `EMPTY_NORMAL_PATH ${workflow.id}: no Exarchos work call resolved on the normal path, and a census that counts nothing cannot tell zero calls from a broken extractor`,
      );
    }
    if (!normalCalls.some((call) => call.via === 'site')) {
      fail(
        `NORMAL_PATH_UNLOCATED ${workflow.id}: no call on the normal path was located in its source, so the count does not depend on the extractor reading it`,
      );
    }

    const boundaryAt = locate(workflow.boundary.cite, `${workflow.id}:boundary`, 'UNRESOLVED_CITE');
    judgements.push({
      workflow: workflow.id,
      path: 'boundary',
      kind: 'boundary',
      subject: 'boundary',
      decision: workflow.boundary.label,
      source: boundaryAt.source,
      line: boundaryAt.line,
      flag: null,
    });
    for (const step of workflow.normal) {
      judgeStep(workflow.id, step.track === undefined ? 'normal' : `normal:${step.track}`, step);
    }

    const exceptions: ExceptionView[] = workflow.exceptions.map((exception) => {
      const label = `${workflow.id}:exception:${exception.id}`;
      let base = normalCalls;
      if (exception.through !== null) {
        const through = exception.through;
        const cut = normalCalls.findIndex((call) => call.call === through);
        const occurrences = normalCalls.filter((call) => call.call === through).length;
        if (cut === -1) fail(`EXCEPTION_THROUGH_NOT_ON_PATH ${label}: ${through}`);
        else if (occurrences > 1) {
          fail(`EXCEPTION_THROUGH_AMBIGUOUS ${label}: ${through} occurs ${occurrences} times on the normal path`);
        } else base = normalCalls.slice(0, cut + 1);
      }
      const extraCalls = exception.extra.flatMap((step) => expand(step, label));
      if (exception.through === null && extraCalls.length === 0 && !exception.reentersNormalPath) {
        fail(`VACUOUS_EXCEPTION ${label}: it runs the whole normal path and adds nothing, so it is not a different path`);
      }
      const trigger = locate(exception.trigger, `${label} trigger`, 'UNRESOLVED_CITE');
      const bound =
        exception.bound === undefined
          ? null
          : { max: exception.bound.max, ...locate(exception.bound.cite, `${label} bound`, 'UNRESOLVED_CITE') };
      judgements.push({
        workflow: workflow.id,
        path: `exception:${exception.id}`,
        kind: 'exception',
        subject: exception.label,
        decision: exception.why,
        source: trigger.source,
        line: trigger.line,
        flag: null,
      });
      for (const step of exception.extra) judgeStep(workflow.id, `exception:${exception.id}`, step);
      return {
        id: exception.id,
        label: exception.label,
        trigger,
        through: exception.through,
        reentersNormalPath: exception.reentersNormalPath,
        bound,
        extraCalls,
        counts: tallyPath([...base, ...extraCalls, ...(exception.reentersNormalPath ? normalCalls : [])]),
      };
    });

    const conditional = workflow.conditional.flatMap((step) => expand(step, `${workflow.id}:conditional`));
    for (const step of workflow.conditional) judgeStep(workflow.id, 'conditional', step);

    const excluded: ExclusionView[] = workflow.excluded.flatMap((exclusion) => {
      const site = resolveSite(exclusion.ref, `${workflow.id}:excluded:${exclusion.kind}`);
      if (site === null) return [];
      const source = fileOf(exclusion.ref.source);
      if (exclusion.kind === 'stale-unregistered' && site.status === 'registered') {
        fail(`STALE_EXCLUSION_IS_REGISTERED ${workflow.id}: ${source}:${site.line} ${site.call} is registered`);
      }
      judgements.push({
        workflow: workflow.id,
        path: 'excluded',
        kind: exclusion.kind,
        subject: site.call,
        decision: exclusion.why,
        source,
        line: site.line,
        flag: exclusion.flag ?? null,
      });
      return [{ call: site.call, kind: exclusion.kind, why: exclusion.why, source, line: site.line }];
    });

    return {
      id: workflow.id,
      skills: workflow.skills.map(fileOf),
      boundary: { label: workflow.boundary.label, ...boundaryAt },
      normal: { calls: normalCalls, counts: normalCounts },
      ...(tracks === undefined ? {} : { tracks }),
      exceptions,
      conditional,
      excluded,
    };
  });

  const sites: Record<string, SiteView[]> = {};
  for (const [key, list] of sitesBySource) {
    sites[fileOf(key)] = list.map((site, index) => {
      const labels = [...(dispositions.get(`${key}#${index}`) ?? [])].sort();
      if (labels.length === 0) {
        fail(`UNDISPOSITIONED_SITE ${fileOf(key)}:${site.line} ${site.call} is on no path and excluded by no judgement`);
      }
      return { line: site.line, endLine: site.endLine, call: site.call, pattern: site.pattern, status: site.status, dispositions: labels };
    });
  }

  const summary: SummaryRow[] = workflows.map((workflow) => ({
    workflow: workflow.id,
    endsAt: workflow.boundary.label,
    normalExarchos: workflow.normal.counts.exarchos.formula,
    normalExarchosAtUnit: workflow.normal.counts.exarchos.atUnit,
    exceptions: workflow.exceptions.map((exception) => ({
      id: exception.id,
      exarchos: exception.counts.exarchos.formula,
      atUnit: exception.counts.exarchos.atUnit,
    })),
    describe: workflow.normal.counts.describe.formula,
    conditionalReads: workflow.conditional.filter((call) => call.role !== 'native').length,
    native: workflow.normal.counts.native.formula,
    ...(workflow.tracks === undefined ? {} : {
      trackNative: Object.fromEntries(Object.entries(workflow.tracks).map(([track, path]) => [track, path.counts.native.formula])),
    }),
  }));

  const census: CallShapeCensus = {
    census: 'static-call-shape',
    evidenceClass: 'hypothesis-baseline',
    caveat: CAVEAT,
    method: METHOD,
    loops: LOOPS,
    summary,
    pins: {
      inputs: Object.entries(inputs.pinnedFiles)
        .map(([file, text]) => ({ file, sha256: sha256(text) }))
        .sort((a, b) => a.file.localeCompare(b.file)),
      registry: {
        file: inputs.registrySource,
        tools: registry.counts.tools,
        visibleTools: registry.counts.visibleTools,
        actions: registry.counts.actions,
        actionIdsSha256: rosterDigest,
      },
      contractAuthority: {
        file: inputs.contractLockSource,
        actionIdRegistryDigest: inputs.actionIdRegistryDigest,
      },
    },
    workflows,
    sites,
    judgements,
    findings: {
      unregisteredSites: Object.entries(sites).flatMap(([source, list]) =>
        list
          .filter((site) => site.status !== 'registered' && site.status !== 'harness')
          .map((site) => ({ source, line: site.line, call: site.call, status: site.status, dispositions: site.dispositions })),
      ),
      flagged: judgements.flatMap((judgement) =>
        judgement.flag === null
          ? []
          : [{ workflow: judgement.workflow, subject: judgement.subject, flag: judgement.flag, source: judgement.source, line: judgement.line }],
      ),
    },
    scope: {
      counted: 'Exarchos calls and harness calls spelled out in the SKILL.md body of each skill that a workflow passes through.',
      lowerBound:
        'The references/ files a SKILL.md names are not read. A call whose only recipe lives there is not counted, so every path here is a lower bound on what the full skill tree prescribes.',
      unreadReferences: Object.entries(model.sources).map(([key, file]) => ({
        skill: file,
        named: namedReferenceFiles(texts.get(key) ?? ''),
      })),
    },
  };

  return { census, errors };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item: unknown) => canonicalize(item));
  if (typeof value === 'object' && value !== null) {
    const out: Record<string, unknown> = {};
    for (const [key, inner] of Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
      out[key] = canonicalize(inner);
    }
    return out;
  }
  return value;
}

/** Sorted keys, two-space indent, trailing newline: the same bytes for the same census. */
export function serializeCallShapeCensus(census: CallShapeCensus): string {
  return `${JSON.stringify(canonicalize(census), null, 2)}\n`;
}

function where(location: Location): string {
  return location.line === null ? location.source : `${location.source}:${location.line}`;
}

export function renderCallShapeSummary(census: CallShapeCensus): string {
  const out: string[] = [
    '<!-- Generated by tools/audit/core/call-shape/measure.ts from the census beside it. Do not edit; regenerate. -->',
    '',
    '# Prescribed call shape (static census)',
    '',
    `> ${census.caveat}`,
    '',
    'One row for each workflow. Counts read `fixed + k*tasks + m*prs + p*pages`. The N=1 columns set every loop variable to 1. Describe calls are Exarchos calls, counted apart from the work calls. Harness calls are not Exarchos calls and are in no Exarchos total. Conditional reads count the Exarchos calls prescribed only under a condition, such as a recovery read.',
    '',
    '| Workflow | Ends at | Exarchos, normal | N=1 | Exception paths, Exarchos (N=1) | Describe | Conditional reads | Harness |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ];
  for (const row of census.summary) {
    const exceptions =
      row.exceptions.length === 0
        ? 'none'
        : row.exceptions.map((exception) => `${exception.id}: ${exception.exarchos} (${exception.atUnit})`).join('<br>');
    const native = row.trackNative === undefined ? row.native
      : Object.entries(row.trackNative).map(([track, count]) => `${track}: ${count}`).join('<br>');
    out.push(
      `| ${row.workflow} | ${row.endsAt} | ${row.normalExarchos} | ${row.normalExarchosAtUnit} | ${exceptions} | ${row.describe} | ${row.conditionalReads} | ${native} |`,
    );
  }

  for (const workflow of census.workflows) {
    out.push(
      '',
      `## ${workflow.id}`,
      '',
      `Skills: ${workflow.skills.map((skill) => `\`${skill}\``).join(', ')}`,
      '',
      `Ends at: ${workflow.boundary.label} (\`${where(workflow.boundary)}\`)`,
      '',
    );
    workflow.normal.calls.forEach((call, index) => {
      const per = call.per === 'once' ? '' : `, ${call.per}`;
      const via = call.via === 'site' ? '' : `, via ${call.via}`;
      out.push(`${index + 1}. \`${call.call}\` (${call.role}${per}${via}) \`${where(call)}\``);
    });
    const outside = workflow.excluded.filter((entry) =>
      entry.kind === 'beyond-boundary' && roleOf(entry.call) !== 'native');
    if (outside.length > 0) {
      out.push('', 'Exarchos calls outside the completed workflow budget:');
      for (const entry of outside) out.push(`- \`${entry.call}\` at \`${where(entry)}\` — ${entry.why}`);
    }
    for (const exception of workflow.exceptions) {
      const runs =
        exception.through === null ? 'the whole normal path' : `the normal path through \`${exception.through}\``;
      const again = exception.reentersNormalPath ? ', then the whole normal path again' : '';
      const extra =
        exception.extraCalls.length === 0
          ? 'no named call'
          : exception.extraCalls.map((call) => `\`${call.call}\``).join(', ');
      const counts = exception.counts;
      out.push(
        '',
        `Exception \`${exception.id}\`: ${exception.label} (\`${where(exception.trigger)}\`)`,
        '',
        `- Runs ${runs}, adds ${extra}${again}.`,
        `- ${exception.bound === null ? '' : 'Through the first correction round: '}Exarchos ${counts.exarchos.formula}, describe ${counts.describe.formula}, harness ${counts.native.formula}.`,
      );
      if (exception.bound !== null) {
        const repeat = tallyPath(exception.extraCalls);
        out.push(`- Each additional round adds Exarchos ${repeat.exarchos.formula}, describe ${repeat.describe.formula}, harness ${repeat.native.formula}.`);
        out.push(`- At most ${exception.bound.max} correction rounds (\`${where(exception.bound)}\`).`);
      }
    }
  }

  out.push('', '## Findings', '');
  const { findings } = census;
  if (findings.unregisteredSites.length === 0) out.push('- No located call names an unregistered action.');
  for (const site of findings.unregisteredSites) {
    out.push(`- Unregistered: \`${site.call}\` (${site.status}) at \`${where(site)}\`, ${site.dispositions.join(', ')}.`);
  }
  for (const flagged of findings.flagged) {
    out.push(`- ${flagged.workflow}, \`${flagged.subject}\` at \`${where(flagged)}\`: ${flagged.flag}`);
  }

  out.push('', '## Scope', '', `- ${census.scope.counted}`, `- ${census.scope.lowerBound}`);
  for (const skill of census.scope.unreadReferences) {
    out.push(`- Not read, named by \`${skill.skill}\`: ${skill.named.map((file) => `\`${file}\``).join(', ') || 'none'}.`);
  }

  const { pins } = census;
  out.push(
    '',
    '## Pins',
    '',
    `- Registry: ${pins.registry.actions} actions over ${pins.registry.tools} tools (${pins.registry.visibleTools} visible), action ids sha256 \`${pins.registry.actionIdsSha256}\` from \`${pins.registry.file}\`.`,
    `- Contract authority \`action-id-registry\` digest \`${pins.contractAuthority.actionIdRegistryDigest ?? 'absent'}\` from \`${pins.contractAuthority.file}\`.`,
  );
  for (const input of pins.inputs) out.push(`- \`${input.file}\` sha256 \`${input.sha256}\``);
  return `${out.join('\n')}\n`;
}
