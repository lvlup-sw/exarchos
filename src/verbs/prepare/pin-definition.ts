/**
 * Pins the full definition of a workflow type, with its `exarchos` extension, for a capsule.
 *
 * The kernel schema keeps a key that it does not declare. So the parse keeps the extension, and the digest covers it.
 * An edit of the extension alone thus gives a new `definitionVersion`, and prepare compiles a new capsule version.
 * The definition in custody also carries the edge conditions of its workflow type.
 *
 * `lowerDefinition` stays the kernel projection. This function does not change it.
 */

import { WorkflowDefinitionV1Schema, type WorkflowDefinitionV1 } from '@lvlup-sw/strategos-contracts';

import { contentDigest } from '../../contract/capsule/capsule-digest.js';
import type { ExarchosDefinition } from '../../workflow/definitions/extension.js';
import { builtInDefinition, isBuiltInDefinitionType, kernelOf } from '../../workflow/definitions/built-in.js';

/**
 * Pin one checked definition of a workflow type with its extension.
 * The parse runs on a deep copy, so the pin shares no object with the definition of the caller.
 *
 * @throws When the definition fails the kernel contract.
 */
export function pinDefinition(workflowType: string, definition: ExarchosDefinition): LoweredDefinition {
  const parsed = WorkflowDefinitionV1Schema.safeParse(structuredClone(definition));
  if (!parsed.success) {
    throw new Error(
      `the pinned '${workflowType}' definition fails the published kernel contract: ${parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ')}`,
    );
  }
  return {
    workflowType,
    definition: parsed.data,
    definitionVersion: contentDigest(parsed.data),
  };
}

export interface LoweredDefinition {
  readonly workflowType: string;
  readonly definition: WorkflowDefinitionV1;
  /** Bare hex over the definition's canonical JSON — the digest a capsule pins. */
  readonly definitionVersion: string;
}

/**
 * Lower one checked definition of a workflow type into a kernel definition.
 *
 * @throws When the kernel part of the definition fails the kernel contract.
 */
export function lowerDefinition(workflowType: string, definition: ExarchosDefinition): LoweredDefinition {
  const parsed = WorkflowDefinitionV1Schema.safeParse(kernelOf(definition));
  if (!parsed.success) {
    throw new Error(
      `the lowered '${workflowType}' definition fails the published kernel contract: ${parsed.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ')}`,
    );
  }
  return {
    workflowType,
    definition: parsed.data,
    definitionVersion: contentDigest(parsed.data),
  };
}

/**
 * Lower one built-in workflow into a kernel definition, or return `undefined`
 * for a type with no authored built-in definition.
 *
 * @throws When the kernel part of the authored definition fails the kernel contract.
 */
export function lowerBuiltInDefinition(workflowType: string): LoweredDefinition | undefined {
  if (!isBuiltInDefinitionType(workflowType)) return undefined;
  return lowerDefinition(workflowType, builtInDefinition(workflowType));
}
