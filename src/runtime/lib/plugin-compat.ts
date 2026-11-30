/** Check the minimum binary version required by a local plugin. */

import * as fs from 'node:fs';
import * as path from 'node:path';

// ─── Types ──────────────────────────────────────────────────────────────────

/**
 * Result returned by {@link checkPluginRootCompatibility}.
 *
 * - `compatible: true, minRequired: null` — non-fatal warning (missing
 *   plugin.json, missing compat metadata). Callers should typically treat
 *   this as a soft advisory, not a hard failure.
 * - `compatible: true, minRequired: "<ver>"` — plugin declares a min
 *   version and the running binary satisfies it.
 * - `compatible: false` — declared `minBinaryVersion` is newer than the
 *   running binary. The `message` field names both versions for stderr.
 */
export interface CompatResult {
  readonly compatible: boolean;
  readonly minRequired: string | null;
  readonly actual: string;
  readonly message: string;
}

// ─── Semver Comparison ──────────────────────────────────────────────────────

/** Compare binary and plugin versions using semver precedence. Missing minor or patch numbers default to zero. */
export function compareSemver(a: string, b: string): number {
  const left = parseSemver(a);
  const right = parseSemver(b);

  // Compare major/minor/patch in order.
  for (let i = 0; i < 3; i++) {
    // `core` is a fixed 3-tuple, so these are always defined for i < 3;
    // `?? 0` narrows the tuple-by-variable-index widening to `number`.
    const l = left.core[i] ?? 0;
    const r = right.core[i] ?? 0;
    if (l !== r) {
      return l - r;
    }
  }

  // Semver §11: a version with a prerelease tag is LESS than the same
  // release without one. If only one side has a prerelease, that side
  // is smaller.
  const aHasPre = left.prerelease.length > 0;
  const bHasPre = right.prerelease.length > 0;
  if (aHasPre && !bHasPre) return -1;
  if (!aHasPre && bHasPre) return 1;
  if (!aHasPre && !bHasPre) return 0;

  // Both have prerelease — compare identifier-by-identifier.
  const len = Math.min(left.prerelease.length, right.prerelease.length);
  for (let i = 0; i < len; i++) {
    const ai = left.prerelease[i] ?? '';
    const bi = right.prerelease[i] ?? '';
    const aNum = /^[0-9]+$/.test(ai);
    const bNum = /^[0-9]+$/.test(bi);

    // Numeric identifiers have lower precedence than alphanumeric.
    if (aNum && !bNum) return -1;
    if (!aNum && bNum) return 1;

    if (aNum && bNum) {
      const diff = Number(ai) - Number(bi);
      if (diff !== 0) return diff;
    } else {
      if (ai < bi) return -1;
      if (ai > bi) return 1;
    }
  }

  // Shorter prerelease list has lower precedence (semver §11).
  return left.prerelease.length - right.prerelease.length;
}

interface ParsedSemver {
  readonly core: readonly [number, number, number];
  readonly prerelease: readonly string[];
}

/**
 * Parse a semver-ish string into normalized components. Not exported —
 * callers should use {@link compareSemver}. See {@link compareSemver} for
 * the tolerated input forms.
 */
function parseSemver(raw: string): ParsedSemver {
  // Strip leading `v` and build metadata (`+...`).
  const noBuild = raw.replace(/^v/, '').split('+')[0] ?? '';
  const [coreStrRaw, ...preParts] = noBuild.split('-');
  const coreStr = coreStrRaw ?? '';
  const prerelease = preParts.length > 0 ? preParts.join('-').split('.') : [];

  const segments = coreStr.split('.');
  const major = toInt(segments[0]);
  const minor = toInt(segments[1]);
  const patch = toInt(segments[2]);

  return {
    core: [major, minor, patch],
    prerelease,
  };
}

function toInt(s: string | undefined): number {
  if (s === undefined || s === '') return 0;
  const n = parseInt(s, 10);
  return Number.isNaN(n) ? 0 : n;
}

// ─── Plugin Compat Check ────────────────────────────────────────────────────

/** Report drift when the installed binary is older than the minimum version declared by the plugin. Missing compatibility metadata yields an advisory. */
export function checkPluginRootCompatibility(
  pluginRoot: string,
  binaryVersion: string,
): CompatResult {
  const pluginJsonPath = path.join(pluginRoot, '.claude-plugin', 'plugin.json');

  // Step 1 — read + parse plugin.json.
  let raw: string;
  try {
    raw = fs.readFileSync(pluginJsonPath, 'utf-8');
  } catch {
    return {
      compatible: true,
      minRequired: null,
      actual: binaryVersion,
      message: `plugin root has no plugin.json at ${pluginJsonPath}`,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      compatible: true,
      minRequired: null,
      actual: binaryVersion,
      message: `plugin.json at ${pluginJsonPath} is not valid JSON`,
    };
  }

  // Step 2 — navigate to metadata.compat.minBinaryVersion safely.
  const minRequired = extractMinBinaryVersion(parsed);
  if (minRequired === null) {
    return {
      compatible: true,
      minRequired: null,
      actual: binaryVersion,
      message: 'plugin.json has no metadata.compat.minBinaryVersion',
    };
  }

  // Step 3 — compare via shared semver helper.
  const cmp = compareSemver(binaryVersion, minRequired);
  if (cmp >= 0) {
    return {
      compatible: true,
      minRequired,
      actual: binaryVersion,
      message: `binary ${binaryVersion} satisfies plugin minBinaryVersion ${minRequired}`,
    };
  }

  return {
    compatible: false,
    minRequired,
    actual: binaryVersion,
    message:
      `binary ${binaryVersion} is older than plugin minBinaryVersion ${minRequired} — ` +
      `upgrade the Remit binary or pin to a plugin version that supports ${binaryVersion}`,
  };
}

// Loose semver gate: accept core (`X`, `X.Y`, `X.Y.Z`) with an optional
// `-prerelease` and `+build` suffix and a leading `v`. Tightening to
// strict semver would be unfriendly to plugins that pin a major or
// major.minor; rejecting `banana` and `2.x` is sufficient.
const SEMVER_LIKE = /^v?\d+(?:\.\d+){0,2}(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;

/**
 * Extract `metadata.compat.minBinaryVersion` from a parsed plugin.json
 * without any assumption that intermediate keys exist. Returns null when
 * the path is absent, the leaf is empty, OR the leaf is not semver-like.
 *
 * A malformed pin would otherwise reach `parseSemver()` which silently
 * coerces invalid segments to 0 and falsely passes drift detection.
 */
function extractMinBinaryVersion(parsed: unknown): string | null {
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  const metadata = obj.metadata;
  if (!metadata || typeof metadata !== 'object') return null;
  const compat = (metadata as Record<string, unknown>).compat;
  if (!compat || typeof compat !== 'object') return null;
  const min = (compat as Record<string, unknown>).minBinaryVersion;
  if (typeof min !== 'string') return null;
  const normalized = min.trim();
  if (normalized.length === 0) return null;
  if (!SEMVER_LIKE.test(normalized)) return null;
  return normalized;
}
