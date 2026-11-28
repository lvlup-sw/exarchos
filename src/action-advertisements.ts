/** Projects allowed ActionIds for the action-contract parity checks. */

import { z } from 'zod';
import { getFullRegistry } from './registry.js';
import { evaluateActionAdmission } from './workflow/admission/action-admission.js';

export const CONTROL_OWNED_VERBS = [
  'retry_with_task',
  'divergent_loop',
] as const;

export type ControlOwnedVerb = (typeof CONTROL_OWNED_VERBS)[number];

const CONTROL_OWNED_VERB_SET: ReadonlySet<string> = new Set(CONTROL_OWNED_VERBS);

export function isControlOwnedVerb(verb: string): verb is ControlOwnedVerb {
  return CONTROL_OWNED_VERB_SET.has(verb);
}

/**
 * Registry advertisement envelope. An
 * advertised item is an allow-decided ActionId plus the workflow-scoped
 * subject it was decided against. Phase names and control verbs are not
 * members of this schema.
 */
export const RegistryAdvertisement = z
  .object({
    actionId: z
      .string()
      .min(1)
      .max(256)
      .regex(
        /^[A-Za-z0-9][A-Za-z0-9._:-]*$/,
        'ActionId may contain only letters, digits, dot, underscore, colon, and hyphen',
      ),
    subject: z
      .object({
        featureId: z.string().min(1).max(256),
        stream: z.string().min(1).max(256),
      })
      .strict(),
    digest: z
      .object({
        algorithm: z.literal('sha256'),
        value: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .strict(),
  })
  .strict();

export type RegistryAdvertisement = z.infer<typeof RegistryAdvertisement>;

export function isRegistryAdvertisement(
  value: unknown,
): value is RegistryAdvertisement {
  return RegistryAdvertisement.safeParse(value).success;
}

export interface ActionAdmissionFacts {
  readonly subject: { readonly featureId: string; readonly stream: string };
  readonly evidence: readonly unknown[];
  readonly authorization?: unknown;
  readonly hsmFacts?: { readonly phase: string; readonly phaseAttemptId?: string };
  /**
   * Optional ActionId subset. When it is absent, the computer considers each contracted,
   * phase-eligible registry action. Control-owned verbs are never candidates.
   */
  readonly actionIds?: readonly string[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isCapabilityGated(contract: unknown): boolean {
  if (!isPlainRecord(contract)) return false;
  const needs = contract.needs;
  return isPlainRecord(needs) && needs.kind === 'declared';
}

function registryActionId(toolName: string, actionName: string): string {
  return `${toolName}.${actionName}`;
}

/**
 * Publishes the registry ActionIds that the shared ActionId evaluator allows. A denied or
 * indeterminate verdict and an evaluation fault give no ActionId. Missing authorization omits each
 * capability-gated ActionId. Without `actionAdmission`, the function publishes nothing.
 */
export function computeRegistryAdvertisements(
  state: { readonly phase?: string; readonly actionAdmission?: ActionAdmissionFacts },
): readonly RegistryAdvertisement[] {
  const facts = state.actionAdmission;
  const phase = facts?.hsmFacts?.phase ?? state.phase;
  if (facts === undefined || !phase) return [];

  const wanted =
    facts.actionIds === undefined ? undefined : new Set(facts.actionIds);
  const advertised: RegistryAdvertisement[] = [];
  const hsmFacts =
    facts.hsmFacts === undefined
      ? { phase }
      : facts.hsmFacts.phaseAttemptId === undefined
        ? { phase: facts.hsmFacts.phase }
        : {
            phase: facts.hsmFacts.phase,
            phaseAttemptId: facts.hsmFacts.phaseAttemptId,
          };

  for (const tool of getFullRegistry()) {
    if (tool.hidden === true) continue;
    for (const action of tool.actions) {
      const actionId = registryActionId(tool.name, action.name);
      if (wanted !== undefined && !wanted.has(actionId)) continue;
      if (isControlOwnedVerb(action.name) || isControlOwnedVerb(actionId)) {
        continue;
      }
      if (!('actionContract' in action)) continue;
      if (action.phases.size === 0 || !action.phases.has(phase)) continue;

      const contract = Reflect.get(action, 'actionContract');
      if (facts.authorization === undefined && isCapabilityGated(contract)) {
        continue;
      }

      try {
        const decision = evaluateActionAdmission(
          actionId,
          {
            actionId,
            subject: facts.subject,
            evidence: facts.evidence,
            authorization: facts.authorization,
            hsmFacts,
          },
          contract,
        );
        if (decision.verdict !== 'allow') continue;
        const parsed = RegistryAdvertisement.safeParse({
          actionId,
          subject: facts.subject,
          digest: decision.digest,
        });
        if (!parsed.success) continue;
        advertised.push(parsed.data);
      } catch {
      }
    }
  }

  return advertised;
}
