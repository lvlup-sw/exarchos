/**
 * The closed version policy of a capsule compiler. Each consumer reads the policy of a compiler name here.
 * Compiler 8, compiler 8-vcs, compiler 9 and compiler 10 get the immutable task semantics. Compiler 8-vcs and later get the integration terms.
 * Compiler 9 and compiler 10 get the stage list. Only compiler 10 gets every stage kind and every built-in workflow.
 *
 * Every other name keeps its historical meaning, and the decoder refuses no name.
 */

import { importedNamespace } from '../../utils/imported-compilers.js';

/** Imported compiler names are bound to the operator-selected source store. */
export function compilerNamespace(version: string | undefined): string {
  return importedNamespace(version) ?? 'remit';
}

/** Use the same compiler generation for new work after importing a workflow. */
export function currentCompilerName(version: string): string {
  const namespace = compilerNamespace(version);
  return namespace === 'remit' ? version : 'remit' + version.slice(namespace.length);
}

/** The name of the immutable compiler with no integration terms. Typed workflows that it prepared keep it. */
export const IMMUTABLE_COMPILER_VERSION = 'remit-prepare-8';

/** The name of the immutable compiler that also pins the integration ref and binds the integration tip. Typed workflows that it prepared keep it. */
export const INTEGRATION_COMPILER_VERSION = 'remit-prepare-8-vcs';

/** The name of the compiler that adds the critic and boundary stages to the integration terms. Typed workflows that it prepared keep it. */
export const CRITIC_BOUNDARY_COMPILER_VERSION = 'remit-prepare-9';

/**
 * The name of the compiler that compiles every built-in workflow into one capsule. Fresh typed plans use it by default.
 * It adds the single-agent, verify and document stage kinds and the track paths of the definitions.
 */
export const WORKFLOW_COMPILER_VERSION = 'remit-prepare-10';

/** The historical names that require a full definition: compiler 7 and each later numbered compiler. */
const FULL_DEFINITION_NAME = /^remit-prepare-(?:[7-9]|[1-9][0-9]+)$/;

/** The semantics that one compiler name selects. */
export interface CompilerPolicy {
  /** Immutable task diffs, a full task graph, typed sources and frozen skips. */
  readonly immutable: boolean;
  /** The capsule pins an integration ref, and settle binds the integration tip. */
  readonly integration: boolean;
  /** A prepared record of this compiler requires a full definition. */
  readonly fullDefinition: boolean;
  /** The capsule graph lists its stages, and settle judges the critic and the synthesis boundary. */
  readonly stages: boolean;
  /**
   * The stage list covers the whole workflow path from its first stage: every stage kind, every built-in and the track that the plan selects.
   * A capsule with no task stage pins no integration term, and the settle walk can take a route edge.
   */
  readonly workflowStages: boolean;
}

/**
 * The policy of one compiler name. A name that is absent or unknown gets the pre-immutable policy.
 * The full definition rule keeps each historical match and adds compiler 8-vcs.
 * Compiler 9 and compiler 10 have explicit rows, because the full definition rule alone gives them the pre-immutable policy.
 */
export function compilerPolicy(version: string | undefined): CompilerPolicy {
  if (version) version = currentCompilerName(version);
  if (version === WORKFLOW_COMPILER_VERSION) return { immutable: true, integration: true, fullDefinition: true, stages: true, workflowStages: true };
  if (version === CRITIC_BOUNDARY_COMPILER_VERSION) return { immutable: true, integration: true, fullDefinition: true, stages: true, workflowStages: false };
  if (version === INTEGRATION_COMPILER_VERSION) return { immutable: true, integration: true, fullDefinition: true, stages: false, workflowStages: false };
  if (version === IMMUTABLE_COMPILER_VERSION) return { immutable: true, integration: false, fullDefinition: true, stages: false, workflowStages: false };
  return { immutable: false, integration: false, fullDefinition: version !== undefined && FULL_DEFINITION_NAME.test(version), stages: false, workflowStages: false };
}
