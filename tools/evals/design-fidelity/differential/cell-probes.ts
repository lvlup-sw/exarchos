/**
 * The probe of a cell: the example of its readings, run on one tree with no model.
 *
 * A call example runs the export with its arguments. A style, text or count example renders the page and
 * reads the first element that the selector matches. `normalValue` gives one form for a value, so a
 * colour that a reader wrote in hex equals the colour that the browser computes.
 */
import { runChecks, type CheckContext } from '../checks.js';
import type { Check } from '../schema.js';
import { canonicalJson, factsOfOutcome } from './probes.js';
import type { Example } from './cells.js';

/** Returns the fact id of an example. Two equal examples have one fact. */
export function exampleFact(example: Example): string {
  return `example ${canonicalJson(example)}`;
}

/** Returns a hex colour as `rgb(r, g, b)`, or null for another text. */
function hexColour(text: string): string | null {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text);
  if (match?.[1] === undefined) return null;
  const digits = match[1].length === 3 ? [...match[1]].map((digit) => digit + digit).join('') : match[1];
  const parts = [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16));
  return `rgb(${parts.join(', ')})`;
}

/**
 * Returns one form of a value. It removes the outer white space. A colour or a length gets lower case and
 * one space after each comma. A hex colour and an opaque `rgba()` become `rgb()`. A JSON text that holds
 * one string gives that string.
 */
export function normalValue(value: string): string {
  let text = value.trim();
  try {
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed === 'string') text = parsed.trim();
    else if (Array.isArray(parsed) && parsed.length === 1 && typeof parsed[0] === 'string') text = parsed[0].trim();
  } catch {
    text = value.trim();
  }
  const lower = text.toLowerCase();
  const hex = hexColour(lower);
  if (hex !== null) return hex;
  const rgba = /^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*1(\.0+)?\s*\)$/.exec(lower);
  if (rgba !== null) return `rgb(${String(rgba[1])}, ${String(rgba[2])}, ${String(rgba[3])})`;
  if (/^(rgb|rgba|hsl)\(|^-?\d*\.?\d+(px|rem|em|%)?$/.test(lower)) return lower.replace(/\s*,\s*/g, ', ');
  return text.replace(/\s+/g, ' ');
}

/** Returns the check that observes an example. */
function checkOf(example: Example): Check {
  if (example.kind === 'call') {
    return { id: 'example', obligationId: 'probe', kind: 'behaviour-call', call: { module: example.module, export: example.export, args: example.args as never[] }, expect: { outcome: 'returns', value: null }, timeoutMs: 10_000 } as Check;
  }
  const base = { id: 'example', obligationId: 'probe', render: example.render, viewportWidth: example.viewportWidth, state: example.state, select: example.select };
  if (example.kind === 'style') return { ...base, kind: 'style-token', property: example.property, expect: { is: 'value', value: 'unset', tolerance: 0 }, alternatives: [] } as Check;
  return { ...base, kind: 'dom-structure', count: { min: 0 }, attributes: {} } as Check;
}

/** The value that an example gives on one tree, or null when the tree gives none. */
export interface ExampleValue {
  readonly fact: string;
  readonly value: string | null;
}

/** Returns the first element of a JSON list of values, as a text, or the whole text when it is no list. */
function firstOf(text: string): string | null {
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed)) return text;
    if (parsed.length === 0) return null;
    const first: unknown = parsed[0];
    return typeof first === 'string' ? first : canonicalJson(first);
  } catch {
    return text;
  }
}

/** Runs the examples of a list on one tree, one after the other, and gives the normal form of each value. */
export async function observeExamples(examples: readonly Example[], context: CheckContext): Promise<ExampleValue[]> {
  const checks = examples.map(checkOf);
  const outcomes = await runChecks(checks, context);
  return examples.map((example, index) => {
    const check = checks[index];
    const outcome = outcomes[index];
    const fact = exampleFact(example);
    if (check === undefined || outcome === undefined || outcome.observed === null) return { fact, value: null };
    const facts = factsOfOutcome(check, outcome);
    const wanted = example.kind === 'call' ? 'result' : example.kind === 'style' ? `style ${example.property}` : example.kind;
    const found = facts.find(([key]) => key.name === wanted)?.[1];
    if (found === undefined) return { fact, value: null };
    const raw = example.kind === 'call' || example.kind === 'count' ? found : firstOf(found);
    return { fact, value: raw === null ? null : normalValue(raw) };
  });
}
