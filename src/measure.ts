/**
 * Text measurement. In a browser we ask a canvas; in Node there is no font
 * engine, so we use Helvetica's advance widths, which are close enough for
 * Arial and most sans-serif system fonts that boxes come out the right size.
 */

export interface Font {
  family: string;
  size: number;
  weight?: string;
}

/** Returns the rendered width of `text` in px. */
export type TextMeasurer = (text: string, font: Font) => number;

// Helvetica advance widths (1/1000 em) for ASCII 32..126, from the AFM.
// prettier-ignore
const HELVETICA = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

/** Rough width of other fonts relative to Helvetica. */
function familyScale(family: string): number {
  const f = family.toLowerCase();
  if (f.includes("verdana")) return 1.15;
  if (f.includes("trebuchet")) return 1.0;
  if (f.includes("mono") || f.includes("courier")) return 1.08;
  if (/georgia|times|garamond|serif/.test(f) && !/^[^,]*sans/.test(f)) {
    return f.startsWith("georgia") ? 1.06 : 0.95;
  }
  return 1;
}

export const approximateMeasurer: TextMeasurer = (text, font) => {
  let units = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code >= 32 && code <= 126) units += HELVETICA[code - 32];
    else if (code >= 0x2e80) units += 1000; // CJK and other wide scripts
    else units += 556;
  }
  const bold = font.weight === "bold" || Number(font.weight) >= 600 ? 1.07 : 1;
  return (units / 1000) * font.size * familyScale(font.family) * bold;
};

/** A canvas-backed measurer, or `undefined` outside a browser. */
export function createCanvasMeasurer(): TextMeasurer | undefined {
  if (typeof document === "undefined") return undefined;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return undefined;
  const cache = new Map<string, number>();
  return (text, font) => {
    const css = `${font.weight ?? "normal"} ${font.size}px ${font.family}`;
    const key = `${css}\u0000${text}`;
    let w = cache.get(key);
    if (w === undefined) {
      ctx.font = css;
      // An unparseable font string is silently ignored (leaving 10px sans-serif),
      // so fall back to a generic family at the right size.
      if (!ctx.font.includes(`${font.size}px`)) ctx.font = `${font.weight ?? "normal"} ${font.size}px sans-serif`;
      w = ctx.measureText(text).width;
      cache.set(key, w);
    }
    return w;
  };
}

/** Greedy word wrap. A single word wider than `maxWidth` gets its own line. */
export function wrapText(text: string, maxWidth: number, font: Font, measure: TextMeasurer): string[] {
  const words = text.split(" ").filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = words[0];
  for (const word of words.slice(1)) {
    const candidate = `${current} ${word}`;
    if (measure(candidate, font) <= maxWidth) current = candidate;
    else {
      lines.push(current);
      current = word;
    }
  }
  lines.push(current);
  return lines;
}
