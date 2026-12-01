/**
 * The normal form of a resolved style value.
 *
 * A length is in `px`. A colour is a lower-case hex colour. A font family has no quotes.
 * Each other value is in lower case with single spaces. A `calc()` of numbers and lengths
 * is computed. A percentage, a viewport unit and each other function stay as written,
 * because static resolution cannot decide them.
 */
import { splitTopLevel } from './css.js';

/** The value of a property with no declaration and no inherited value. */
export const UNSET = 'unset';

/** The root font size in `px` when the `html` element declares none. */
export const DEFAULT_ROOT_FONT_SIZE = 16;

/** The CSS colour names with their hex colours, as `name:rrggbb` pairs. */
const COLOUR_NAMES = `aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc
bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887
cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c
cyan:00ffff darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9
darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000
darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f
darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969
dodgerblue:1e90ff firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc
ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080
honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa
lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff
lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a
lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de
lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 mediumaquamarine:66cdaa
mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee
mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa
mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23
orange:ffa500 orangered:ff4500 orchid:da70d6 palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee
palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6
purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072
sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 skyblue:87ceeb slateblue:6a5acd
slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080
thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5
yellow:ffff00 yellowgreen:9acd32`;

/** The hex colour of each CSS colour name. */
const NAMED_COLOURS: ReadonlyMap<string, string> = new Map(
  COLOUR_NAMES.split(/\s+/).map((pair): [string, string] => {
    const [name = '', hex = ''] = pair.split(':');
    return [name, `#${hex}`];
  }),
);

/** The properties whose value is one colour. A colour name is read only there. */
const COLOUR_PROPERTY = /^(?:color|background-color|border-(?:top|right|bottom|left)-color)$/;

/** The properties whose value is one length. A bare `0` is `0px` only there. */
const LENGTH_PROPERTY =
  /^(?:(?:margin|padding)-(?:top|right|bottom|left)|(?:row|column)-gap|(?:min-|max-)?width|height|border-(?:top|right|bottom|left)-width|border-(?:top|bottom)-(?:left|right)-radius|font-size|letter-spacing)$/;

/** The pattern of a length in a unit that the resolution turns into `px`. */
const LENGTH_PATTERN = /^([-+]?(?:\d+\.?\d*|\.\d+))(px|rem|em)$/;

/** The font sizes that a length needs: `em` in `px`, or null when it is not known, and `rem` in `px`. */
export interface LengthContext {
  readonly emPx: number | null;
  readonly remPx: number;
}

/** Tells if a property holds one colour. */
export function isColourProperty(property: string): boolean {
  return COLOUR_PROPERTY.test(property);
}

/** Returns the number of a `px` length, or null when the value is not one. */
export function parsePx(value: string): number | null {
  const match = /^([-+]?(?:\d+\.?\d*|\.\d+))px$/.exec(value);
  return match === null ? null : Number(match[1]);
}

/** Returns a `px` length with at most four decimal places. */
export function formatPx(length: number): string {
  const rounded = Math.round(length * 10_000) / 10_000;
  return `${Object.is(rounded, -0) ? 0 : rounded}px`;
}

/** Returns two hex digits for a channel between 0 and 255. */
function hexByte(channel: number): string {
  return Math.min(255, Math.max(0, Math.round(channel)))
    .toString(16)
    .padStart(2, '0');
}

/** Reads one channel of `rgb()`: a number, or a percentage of 255. */
function readChannel(text: string): number | null {
  const match = /^([-+]?(?:\d+\.?\d*|\.\d+))(%?)$/.exec(text);
  if (match === null) return null;
  return match[2] === '%' ? (Number(match[1]) * 255) / 100 : Number(match[1]);
}

/** Reads the alpha of `rgb()`: a number between 0 and 1, or a percentage. */
function readAlpha(text: string): number | null {
  const match = /^([-+]?(?:\d+\.?\d*|\.\d+))(%?)$/.exec(text);
  if (match === null) return null;
  return match[2] === '%' ? Number(match[1]) / 100 : Number(match[1]);
}

/** Returns a hex colour with the alpha digits removed when the colour is opaque. */
function withAlpha(rgb: string, alpha: string): string {
  return alpha === 'ff' ? `#${rgb}` : `#${rgb}${alpha}`;
}

/** Reads `rgb()` or `rgba()`, with commas or with spaces and a slash. */
function rgbToHex(token: string): string | null {
  const match = /^rgba?\((.*)\)$/.exec(token);
  if (match === null) return null;
  const parts = (match[1] ?? '').split(/[\s,/]+/).filter((part) => part !== '');
  if (parts.length !== 3 && parts.length !== 4) return null;
  const channels = parts.slice(0, 3).map(readChannel);
  const alpha = parts[3] === undefined ? 1 : readAlpha(parts[3]);
  if (alpha === null) return null;
  let rgb = '';
  for (const channel of channels) {
    if (channel === null) return null;
    rgb += hexByte(channel);
  }
  return withAlpha(rgb, hexByte(alpha * 255));
}

/**
 * Returns the lower-case hex form of a colour token, or null when the token is no colour.
 * It reads a hex colour, `rgb()` and `rgba()`. With `names`, it reads a colour name too.
 */
export function toHexColour(token: string, names: boolean): string | null {
  const text = token.toLowerCase();
  const hex = /^#([0-9a-f]{3,8})$/.exec(text)?.[1];
  if (hex !== undefined) {
    if (hex.length === 3 || hex.length === 4) {
      const wide = [...hex].map((digit) => digit + digit).join('');
      return withAlpha(wide.slice(0, 6), wide.slice(6) || 'ff');
    }
    if (hex.length === 6 || hex.length === 8) return withAlpha(hex.slice(0, 6), hex.slice(6) || 'ff');
    return null;
  }
  if (text.startsWith('rgb')) return rgbToHex(text);
  if (!names) return null;
  if (text === 'transparent') return '#00000000';
  return NAMED_COLOURS.get(text) ?? null;
}

/** A number of a `calc()` expression. `px` is true for a length. */
interface CalcValue {
  readonly amount: number;
  readonly px: boolean;
}

/**
 * Computes a `calc()` expression of numbers and of lengths in `px`, `rem` and `em`. It reads
 * `+`, `-`, `*`, `/` and round brackets. An expression with another unit or with a
 * percentage gives null, because static resolution cannot decide it.
 */
export function evaluateCalc(expression: string, context: LengthContext): string | null {
  const source = expression.toLowerCase().replace(/calc\(/g, '(');
  const tokens = source.match(/(?:\d+\.?\d*|\.\d+)(?:[a-z%]+)?|[-+*/()]/g) ?? [];
  if (tokens.join('') !== source.replace(/\s+/g, '')) return null;
  let index = 0;
  const factor = (): CalcValue | null => {
    const token = tokens[index];
    index += 1;
    if (token === undefined) return null;
    if (token === '-' || token === '+') {
      const inner = factor();
      return inner === null ? null : { amount: token === '-' ? -inner.amount : inner.amount, px: inner.px };
    }
    if (token === '(') {
      const inner = sum();
      index += 1;
      return tokens[index - 1] === ')' ? inner : null;
    }
    const match = /^(\d+\.?\d*|\.\d+)([a-z%]*)$/.exec(token);
    if (match === null) return null;
    const amount = Number(match[1]);
    if (match[2] === '') return { amount, px: false };
    if (match[2] === 'px') return { amount, px: true };
    if (match[2] === 'rem') return { amount: amount * context.remPx, px: true };
    return match[2] === 'em' && context.emPx !== null ? { amount: amount * context.emPx, px: true } : null;
  };
  const product = (): CalcValue | null => {
    let left = factor();
    while (left !== null && (tokens[index] === '*' || tokens[index] === '/')) {
      const mark = tokens[index];
      index += 1;
      const right = factor();
      if (right === null) return null;
      if (mark === '*') left = left.px && right.px ? null : { amount: left.amount * right.amount, px: left.px || right.px };
      else left = right.px || right.amount === 0 ? null : { amount: left.amount / right.amount, px: left.px };
    }
    return left;
  };
  const sum = (): CalcValue | null => {
    let left = product();
    while (left !== null && (tokens[index] === '+' || tokens[index] === '-')) {
      const mark = tokens[index];
      index += 1;
      const right = product();
      if (right === null || right.px !== left.px) return null;
      left = { amount: mark === '+' ? left.amount + right.amount : left.amount - right.amount, px: left.px };
    }
    return left;
  };
  const result = sum();
  if (result === null || index !== tokens.length) return null;
  return result.px ? formatPx(result.amount) : String(Math.round(result.amount * 10_000) / 10_000);
}

/** Tells if a resolved value holds a function that static resolution did not compute. */
export function isOpaqueValue(value: string): boolean {
  return value.includes('(');
}

/** Returns the normal form of one token of a value. */
function normaliseToken(property: string, token: string, context: LengthContext): string {
  const text = token.toLowerCase();
  const colour = toHexColour(text, isColourProperty(property));
  if (colour !== null) return colour;
  if (text.startsWith('calc(')) return evaluateCalc(text, context) ?? text;
  const length = LENGTH_PATTERN.exec(text);
  if (length !== null) {
    const amount = Number(length[1]);
    if (length[2] === 'px') return formatPx(amount);
    if (length[2] === 'rem') return formatPx(amount * context.remPx);
    return context.emPx === null ? text : formatPx(amount * context.emPx);
  }
  if (LENGTH_PROPERTY.test(property) && /^[-+]?0+(?:\.0+)?$/.test(text)) return '0px';
  return text;
}

/** Returns the normal form of a resolved value of one property. */
export function normaliseValue(property: string, value: string, context: LengthContext): string {
  if (property === 'font-family') {
    return splitTopLevel(value, 'comma')
      .map((family) => family.replace(/^["']|["']$/g, '').replace(/\s+/g, ' ').trim().toLowerCase())
      .join(', ');
  }
  return splitTopLevel(value, 'space')
    .map((token) => normaliseToken(property, token, context))
    .join(' ');
}

/** Returns the normal form of a value that a check expects: lower case, single spaces, hex colours. */
export function normaliseExpected(property: string, value: string): string {
  return normaliseValue(property, value, { emPx: null, remPx: DEFAULT_ROOT_FONT_SIZE });
}
