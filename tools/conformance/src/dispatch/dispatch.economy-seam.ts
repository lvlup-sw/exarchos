/**
 * The economy-seam no-bypass gate. It checks by source structure that every result branch of
 * `dispatch()` sends the raw handler payload through `enforceResponseEconomy`.
 * Each raw handler invocation is the argument of `enforceResponseEconomy`.
 * A call to the economy seam on a nearby line does not satisfy this check.
 */
import fs from 'node:fs';
import type { PluginFinding } from '../../../../src/review/check-catalog.js';

const SOURCE = 'economy-seam';

/**
 * The `const coreHandler = ...` binding inside `dispatch()`. It is the origin of the uncapped payload,
 * so the seam must enclose each place that calls or wraps it.
 */
const CORE_HANDLER_DECL_RE = /\bconst\s+coreHandler\s*=/;

/**
 * A `coreHandler(...)` call that is the direct argument of the seam:
 * `enforceResponseEconomy( [await] coreHandler(`. The `coreHandler` token index
 * within a match anchors the guarded call site.
 */
const GUARDED_CALL_RE =
  /\benforceResponseEconomy\s*\(\s*(?:await\s+)?coreHandler\s*\(/g;

/** Every occurrence of the `coreHandler` identifier (call or reference). */
const ANY_CORE_HANDLER_RE = /\bcoreHandler\b/g;

/**
 * Replaces comments with whitespace of equal length. Tokens in comments then do not match, and the
 * reported line numbers stay exact.
 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' '))
    .replace(/\/\/[^\n]*/g, (m) => ' '.repeat(m.length));
}

/** 1-indexed line number of a byte offset. */
function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === '\n') line++;
  }
  return line;
}

/** Collect the `coreHandler`-token offsets claimed by a guard pattern. */
function guardedHandlerOffsets(src: string, re: RegExp): Set<number> {
  const offsets = new Set<number>();
  for (const m of src.matchAll(re)) {
    const rel = m[0].lastIndexOf('coreHandler');
    if (rel >= 0 && m.index !== undefined) offsets.add(m.index + rel);
  }
  return offsets;
}

/**
 * Scans `dispatch()` source for raw-handler uses that the seam does not enclose (Axis A).
 *
 * @param filePath Path to `dispatch.ts`. The function reads it when `source` is absent.
 * @param source  Optional source text for tests.
 * @returns One finding for each `coreHandler` use outside the seam. It adds one more finding when the
 *   declaration or all use sites are gone, so a rename cannot pass the gate.
 */
export function lintDispatchEconomyBypass(
  filePath: string,
  source?: string,
): PluginFinding[] {
  const raw = source ?? fs.readFileSync(filePath, 'utf8');
  const src = stripComments(raw);
  const findings: PluginFinding[] = [];

  const guarded = guardedHandlerOffsets(src, GUARDED_CALL_RE);

  const declMatch = CORE_HANDLER_DECL_RE.exec(src);
  const declHandlerOffset = declMatch
    ? declMatch.index + declMatch[0].lastIndexOf('coreHandler')
    : -1;

  let siteCount = 0;
  for (const m of src.matchAll(ANY_CORE_HANDLER_RE)) {
    const idx = m.index;
    if (idx === undefined || idx === declHandlerOffset) continue;
    siteCount += 1;
    if (guarded.has(idx)) continue;

    findings.push({
      source: SOURCE,
      severity: 'HIGH',
      file: filePath,
      line: lineAt(raw, idx),
      message:
        `dispatch() references the raw tool handler at line ${lineAt(raw, idx)} ` +
        `outside the response-economy seam. A raw-handler call must be the direct ` +
        `argument of enforceResponseEconomy(...). Proximity to an unrelated seam call does not count ` +
        `(INV-17 Axis-2).`,
    });
  }

  if (declHandlerOffset < 0 || siteCount === 0) {
    findings.push({
      source: SOURCE,
      severity: 'HIGH',
      file: filePath,
      message:
        `economy no-bypass gate found no coreHandler ` +
        `${declHandlerOffset < 0 ? 'declaration' : 'invocation sites'} in dispatch() — ` +
        `the seam anchor may have been renamed or removed. Update this gate to track the new anchor.`,
    });
  }

  return findings;
}
