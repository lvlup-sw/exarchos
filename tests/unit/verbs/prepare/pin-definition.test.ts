// These tests check the pin of a full definition. The pin keeps the `remit` extension, and its digest covers it.
// The five built-in digests are literals in this file. A change of a definition file or of the pin moves them,
// and the process pins of the compiler change with them.
//
// @oracle-sources: ../../../../src/verbs/prepare/pin-definition.ts, hand-pinned digest literals

import { describe, expect, it } from 'vitest';

import { contentDigest } from '../../../../src/contract/capsule/capsule-digest.js';
import { baseValidCapsule } from '../../../../src/contract/capsule/remit-capsule-fixtures.js';
import { lowerBuiltInDefinition, lowerDefinition, pinDefinition } from '../../../../src/verbs/prepare/pin-definition.js';
import { decodePreparedBundle, encodePreparedBundle } from '../../../../src/verbs/prepare/prepared-record.js';
import {
  BUILT_IN_WORKFLOW_TYPES,
  builtInDefinition,
} from '../../../../src/workflow/definitions/built-in.js';
import { checkDefinitionDocument, type RemitDefinition } from '../../../../src/workflow/definitions/extension.js';
import { releaseCheckDefinition } from '../../../helpers/definitions/user-definition.js';

/**
 * The pinned digest of each built-in definition with its extension.
 * The process pins of the feature and refactor digests name these literals.
 */
const PINNED_DIGESTS: Readonly<Record<string, string>> = {
  feature: 'f5d32f859937049e44d1ff03a296fe23b21475a37c57474d9ae165f5b8e6d799',
  debug: '31906a150713304ccdf6d1961baaa1393b96850c2e61ac23d4a7253bd13f5ae2',
  refactor: 'a6301ce43846f141c86e588ea96669850520de5f49cd301c2d57b2f4f2a06c09',
  oneshot: 'e9aa1535e071b3f9b500a5b2df2b06edc72fa7c97dd563d02435eab71ee4b7c9',
  discovery: '3339012fe3db5c6a0c877cdbc28f883629aa90d3bd516fbab2fdbe96ee601aec',
};

/** True when the value is a plain JSON object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Returns the value as an object, or throws with its path. */
function recordAt(value: unknown, at: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Error(`${at} is not an object`);
  return value;
}

/** Checks one raw user document with no own rules, or throws with its findings. */
function checked(raw: unknown): RemitDefinition {
  const result = checkDefinitionDocument(raw, () => []);
  if (!result.ok) throw new Error(`the user definition fails its checks: ${JSON.stringify(result.findings)}`);
  return result.definition;
}

describe('the pin of a full definition', () => {
  /** Each built-in gives its pinned literal, and each pinned digest differs from the kernel digest of its type. */
  it('PinDefinition_TheFiveBuiltIns_GiveThePinnedDigests', () => {
    expect(Object.keys(PINNED_DIGESTS).sort()).toStrictEqual([...BUILT_IN_WORKFLOW_TYPES].sort());
    for (const type of BUILT_IN_WORKFLOW_TYPES) {
      const pinned = pinDefinition(type, builtInDefinition(type));
      expect(pinned.definitionVersion, type).toBe(PINNED_DIGESTS[type]);
      expect(pinned.definitionVersion, type).not.toBe(lowerBuiltInDefinition(type)?.definitionVersion);
    }
  });

  /** An edit of the extension alone moves the pinned digest. The kernel digest of the same two documents stays. */
  it('PinDefinition_AUserExtensionEdit_MovesTheDefinitionVersion', () => {
    const original = releaseCheckDefinition();
    const edited = releaseCheckDefinition();
    const edges = recordAt(recordAt(edited.remit, 'remit').edges, 'edges');
    recordAt(recordAt(edges['build->verify'], 'build->verify').obligation, 'obligation').gateId = 'release-gate';

    const before = pinDefinition('release-check', checked(original));
    const after = pinDefinition('release-check', checked(edited));
    expect(after.definitionVersion).not.toBe(before.definitionVersion);
    expect(lowerDefinition('release-check', checked(edited)).definitionVersion).toBe(
      lowerDefinition('release-check', checked(original)).definitionVersion,
    );
  });

  /** The result names the type, holds the definition with its extension, and digests that definition. */
  it('PinDefinition_ReturnsALoweredDefinition', () => {
    const definition = builtInDefinition('feature');
    const pinned = pinDefinition('feature', definition);
    expect(Object.keys(pinned).sort()).toStrictEqual(['definition', 'definitionVersion', 'workflowType']);
    expect(pinned.workflowType).toBe('feature');
    expect(pinned.definition.remit).toStrictEqual(definition.remit);
    expect(pinned.definition.name).toBe(definition.name);
    expect(pinned.definitionVersion).toBe(contentDigest(pinned.definition));
  });

  /** A bundle that holds a pinned definition decodes with the extension, and the decoded definition keeps the pinned digest. */
  it('PreparedBundle_ASixBundle_DecodesWithItsExtension', () => {
    const pinned = pinDefinition('feature', builtInDefinition('feature'));
    const decoded = decodePreparedBundle(encodePreparedBundle({ capsule: baseValidCapsule(), definition: pinned.definition }));
    expect(decoded.definition).toStrictEqual(pinned.definition);
    expect(decoded.definition.remit).toStrictEqual(builtInDefinition('feature').remit);
    expect(contentDigest(decoded.definition)).toBe(PINNED_DIGESTS.feature);
  });
});
