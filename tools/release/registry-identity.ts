import { digestText } from '../../src/contract/authority-digest.js';
import { CONTRACT_EXIT_CODES, FAMILY_DEFAULTS, STABLE_ERROR_REGISTRY } from '../../src/contract/error-families.js';
import { canonicalJson, PROTECTED_CONTEXT_FIELDS } from '../../src/contract/request-context.js';
import { ContractIdentitySchema, type ContractIdentity } from '../../src/install/release/build-identity.js';
import { getActions, type ToolAction } from '../../src/registry.js';
import { zodToJsonSchema } from '../../src/utils/json-schema.js';

const REGISTRY_IDENTITY_VERSION = 'registry/v1';

/** Each release stamps the public contract of the registry it builds. */
export function contractIdentityFromRegistry(actions: readonly ToolAction[] = getActions()): ContractIdentity {
  const names = new Set<string>();
  const verbs = [...actions].sort((left, right) =>
    left.name === right.name ? 0 : left.name < right.name ? -1 : 1,
  ).map(action => {
    if (names.has(action.name)) {
      throw new Error(`duplicate verb in release contract: ${action.name}`);
    }
    if (action.actionContract === undefined) {
      throw new Error(`missing action contract for release verb: ${action.name}`);
    }
    names.add(action.name);
    return {
      name: action.name,
      input: zodToJsonSchema(action.schema, { io: 'input' }),
      output: zodToJsonSchema(action.outputSchema, { io: 'output' }),
      cli: action.cli,
      annotations: action.annotations,
      posture: action.posture,
      phases: [...action.phases].sort(),
      roles: [...action.roles].sort(),
      contract: action.actionContract,
    };
  });
  const errorCodes = Object.fromEntries(
    Object.entries(STABLE_ERROR_REGISTRY).map(([code, { layer, exitCode, retry }]) => [
      code, { layer, exitCode, retry },
    ]),
  );
  const failureDefaults = Object.fromEntries(
    Object.entries(FAMILY_DEFAULTS).map(([layer, { code, exitCode, retry }]) => [
      layer, { code, exitCode, retry },
    ]),
  );
  const digest = digestText(canonicalJson({
    version: REGISTRY_IDENTITY_VERSION,
    verbs,
    errorCodes,
    exitCodes: CONTRACT_EXIT_CODES,
    failureDefaults,
    protectedContextFields: [...PROTECTED_CONTEXT_FIELDS].sort(),
  }));
  return ContractIdentitySchema.parse({
    digest,
    approvedBy: REGISTRY_IDENTITY_VERSION,
    authorityCount: verbs.length,
  });
}
