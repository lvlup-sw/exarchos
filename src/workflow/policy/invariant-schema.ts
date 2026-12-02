/** Strategos owns the catalog wire shape. Remit applies its local evaluation limits. */
import { CheckNodeSchema as GeneratedCheckNodeSchema, EnforcementSchema as GeneratedEnforcementSchema, InvariantEntrySchema, type CheckNode, type InvariantEntry } from '@lvlup-sw/strategos-contracts';
import { z } from 'zod';

import { checkPatternProblem, MAX_CHECK_GLOB_LENGTH } from './check-pattern.js';

export type { CheckNode, Enforcement, InvariantEntry as InvariantEntryV3 } from '@lvlup-sw/strategos-contracts';
export type CheckLeaf = Extract<CheckNode, { kind: string }>;
export type LeafKind = CheckLeaf['kind'];

export const EvidenceCheckSchema = z.object({ evidence: z.literal('integration-suite-passed') }).strict();
export type CatalogEnforcement = z.infer<typeof GeneratedEnforcementSchema> | {
  mode: 'check';
  check: z.infer<typeof EvidenceCheckSchema>;
};

type CheckPath = (string | number)[];

function checkGlob(glob: string | undefined, path: CheckPath, ctx: z.RefinementCtx): void {
  if (glob !== undefined && glob.length > MAX_CHECK_GLOB_LENGTH) {
    ctx.addIssue({
      code: 'custom',
      path,
      message: `file-glob has ${glob.length} characters. The maximum is ${MAX_CHECK_GLOB_LENGTH}.`,
    });
  }
}

/** Traverses a validated tree so RE2 and glob size limits apply under every combinator. */
function checkLimits(node: CheckNode, path: CheckPath, ctx: z.RefinementCtx): void {
  if ('kind' in node) {
    const problem = checkPatternProblem(node.pattern);
    if (problem !== undefined) {
      ctx.addIssue({ code: 'custom', path: [...path, 'pattern'], message: problem });
    }
    checkGlob(node['file-glob'], [...path, 'file-glob'], ctx);
    return;
  }
  if ('all-of' in node) {
    node['all-of'].forEach((child, index) => checkLimits(child, [...path, 'all-of', index], ctx));
    return;
  }
  if ('any-of' in node) {
    node['any-of'].forEach((child, index) => checkLimits(child, [...path, 'any-of', index], ctx));
    return;
  }
  if ('not' in node) {
    checkLimits(node.not, [...path, 'not'], ctx);
    return;
  }
  checkGlob(node.scope['file-glob'], [...path, 'scope', 'file-glob'], ctx);
  checkLimits(node.node, [...path, 'node'], ctx);
}

export const CheckNodeSchema = GeneratedCheckNodeSchema.superRefine((node, ctx) => {
  checkLimits(node, [], ctx);
});

export const EnforcementSchema = GeneratedEnforcementSchema.superRefine((enforcement, ctx) => {
  if (enforcement.mode === 'check') checkLimits(enforcement.check, ['check'], ctx);
});

export const InvariantEntryV3Schema = InvariantEntrySchema.superRefine((entry: InvariantEntry, ctx) => {
  if (entry.enforcement?.mode === 'check') {
    checkLimits(entry.enforcement.check, ['enforcement', 'check'], ctx);
  }
});
