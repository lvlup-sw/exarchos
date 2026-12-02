/**
 * The effect provider for the verb router.
 * A capability registration names this provider.
 * `validateEffectProviders` checks the entry against the live effect ledger.
 * The map is not a second ownership authority.
 */

import {
  EFFECT_OWNERSHIP,
  type EffectClass,
  type EffectOwnershipRule,
} from '../architecture/effect-ledger.js';

/** The effect provider of the verb router. It names the handler area and the ledger owner. */
export interface EffectProvider {
  /** The provider id. It matches the declaring tool name `remit`. */
  readonly tool: string;
  /** The module-directory prefix, with forward slashes. */
  readonly area: string;
  /** The single effect-ledger owner name that backs `area`. */
  readonly owner: string;
  /** The effect class that the owner governs. */
  readonly effectClass: EffectClass;
}

/**
 * The verb router is the one provider.
 * Its area is the directory of the router module.
 * The check requires exactly one live ledger rule for the entry.
 */
export const EFFECT_PROVIDERS: readonly EffectProvider[] = Object.freeze([
  { tool: 'remit', area: 'verbs/', owner: 'orchestrate-fs', effectClass: 'filesystem' },
]);

/** One fault from the check of the provider map against the ledger. */
export interface ProviderValidationDiagnostic {
  readonly code: 'UNBACKED_PROVIDER' | 'DUPLICATE_PROVIDER';
  readonly tool: string;
  readonly message: string;
}

/**
 * Whether `rule` backs `provider`.
 * The rule must have the same effect class and owner, and its match prefix must equal the provider area.
 */
export function ruleBacksProvider(rule: EffectOwnershipRule, provider: EffectProvider): boolean {
  return (
    rule.effectClass === provider.effectClass &&
    rule.owner === provider.owner &&
    rule.match === provider.area
  );
}

/**
 * Check the provider map against the live effect ledger.
 * It returns one diagnostic for each fault and does not throw.
 * `ok` is true when each provider has exactly one backing rule and no tool has two providers.
 */
export function validateEffectProviders(
  providers: readonly EffectProvider[] = EFFECT_PROVIDERS,
  rules: readonly EffectOwnershipRule[] = EFFECT_OWNERSHIP,
): { readonly ok: boolean; readonly diagnostics: readonly ProviderValidationDiagnostic[] } {
  const diagnostics: ProviderValidationDiagnostic[] = [];
  const seen = new Set<string>();

  for (const provider of providers) {
    if (seen.has(provider.tool)) {
      diagnostics.push({
        code: 'DUPLICATE_PROVIDER',
        tool: provider.tool,
        message: `tool '${provider.tool}' has more than one effect provider. Exactly one is required`,
      });
    }
    seen.add(provider.tool);

    const backing = rules.filter((rule) => ruleBacksProvider(rule, provider));
    if (backing.length !== 1) {
      diagnostics.push({
        code: 'UNBACKED_PROVIDER',
        tool: provider.tool,
        message:
          `effect provider for tool '${provider.tool}' (owner '${provider.owner}', ` +
          `area '${provider.area}', class '${provider.effectClass}') is backed by ` +
          `${backing.length} live EFFECT_OWNERSHIP rules. Exactly one is required. ` +
          `The effect ledger changed under the provider map. Reconcile it.`,
      });
    }
  }

  const sorted = [...diagnostics].sort((a, b) =>
    `${a.tool}\u0000${a.code}` < `${b.tool}\u0000${b.code}` ? -1 : 1,
  );
  return { ok: sorted.length === 0, diagnostics: sorted };
}

/** Thrown when the provider map has drifted from the live effect ledger. */
export class ProviderValidationError extends Error {
  override readonly name = 'ProviderValidationError';
  readonly diagnostics: readonly ProviderValidationDiagnostic[];
  constructor(diagnostics: readonly ProviderValidationDiagnostic[]) {
    super(
      `effect-provider map drifted from the ledger. ${diagnostics.length} fault(s):\n` +
        diagnostics.map((d) => `  [${d.code}] ${d.tool}: ${d.message}`).join('\n'),
    );
    this.diagnostics = diagnostics;
  }
}

/**
 * Return the provider map, or throw {@link ProviderValidationError} on drift.
 * A stale provider fails here and does not show as a false missing-owner break.
 */
export function assertValidProviders(
  providers: readonly EffectProvider[] = EFFECT_PROVIDERS,
  rules: readonly EffectOwnershipRule[] = EFFECT_OWNERSHIP,
): readonly EffectProvider[] {
  const verdict = validateEffectProviders(providers, rules);
  if (!verdict.ok) throw new ProviderValidationError(verdict.diagnostics);
  return providers;
}
