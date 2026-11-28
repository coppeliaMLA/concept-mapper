/**
 * SVG rendering. Output is a self-contained string with presentation
 * attributes rather than a stylesheet, so it survives being pasted into
 * other tools (Inkscape, Excalidraw, Word, Google Docs).
 */
import { parse, type ConceptMap, type Direction } from "./parser.js";
import { layoutMap, LINE_HEIGHT, type LaidOutMap, type Point } from "./layout.js";
import { approximateMeasurer, createCanvasMeasurer, type TextMeasurer } from "./measure.js";
import { resolveTheme, type Theme } from "./themes.js";

export interface RenderOptions {
  /** A built-in theme name or a full/partial theme object. Default `"default"`. */
  theme?: string | Partial<Theme>;
  /** Overrides applied on top of the chosen theme. */
  themeVariables?: Partial<Theme>;
  /**
   * Direction used when the source does not set one. Default `"LR"`.
   * A `direction` line in the source always wins.
   */
  direction?: Direction;
  /** Prefix for ids inside the SVG; set it when several maps share a page. */
  id?: string;
  /**
   * `true` (default) sets `max-width` and lets the SVG shrink with its container,
   * like mermaid. `false` writes fixed width/height.
   */
  responsive?: boolean;
  /** Custom text measurement. Defaults to canvas in browsers, font metrics in Node. */
  measureText?: TextMeasurer;
}

let autoId = 0;

/** Parse and render concept-map source (or an already parsed map) to an SVG string. */
export function render(input: string | ConceptMap, options: RenderOptions = {}): string {
  const map = typeof input === "string" ? parse(input) : input;
  const theme = resolveTheme(options.theme, options.themeVariables);
  const measure = options.measureText ?? createCanvasMeasurer() ?? approximateMeasurer;
  const laid = layoutMap(map, theme, measure, options.direction);
  return toSvg(laid, theme, {
    id: options.id ?? `concept-map-${++autoId}`,
    responsive: options.responsive ?? true,
  });
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const num = (n: number) => (Math.round(n * 100) / 100).toString();

/**
 * Smooth path through every point (uniform Catmull-Rom as cubic Béziers).
 * Unlike mermaid's basis curve it passes through dagre's label positions,
 * so relation labels always sit on their line.
 */
export function smoothPath(points: Point[]): string {
  if (points.length === 0) return "";
  const p = (q: Point) => `${num(q.x)},${num(q.y)}`;
  if (points.length < 3) return `M${points.map(p).join("L")}`;
  let d = `M${p(points[0])}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(i - 1, 0)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(i + 2, points.length - 1)];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += `C${p(c1)},${p(c2)},${p(p2)}`;
  }
  return d;
}

/** Pull the last point back so the line ends under the arrowhead, not past its tip. */
function shortenEnd(points: Point[], by: number): Point[] {
  const out = points.slice();
  const end = out[out.length - 1];
  const prev = out[out.length - 2];
  const len = Math.hypot(end.x - prev.x, end.y - prev.y);
  if (len <= by) return out;
  out[out.length - 1] = {
    x: end.x - ((end.x - prev.x) / len) * by,
    y: end.y - ((end.y - prev.y) / len) * by,
  };
  return out;
}

function textBlock(
  lines: string[],
  cx: number,
  cy: number,
  size: number,
  fill: string,
  theme: Theme,
): string {
  const lh = size * LINE_HEIGHT;
  const top = cy - (lines.length * lh) / 2;
  const tspans = lines
    .map((line, i) => `<tspan x="${num(cx)}" y="${num(top + i * lh + lh / 2 + size * 0.35)}">${esc(line)}</tspan>`)
    .join("");
  return `<text text-anchor="middle" font-family="${esc(theme.fontFamily)}" font-size="${size}" font-weight="${esc(
    theme.fontWeight,
  )}" fill="${esc(fill)}">${tspans}</text>`;
}

export function toSvg(laid: LaidOutMap, theme: Theme, opts: { id: string; responsive: boolean }): string {
  const { id } = opts;
  const { width, height } = laid;
  const arrowId = `${id}-arrow`;
  const a = theme.arrowSize;
  const inset = Math.min(a * 0.5, 4);

  const out: string[] = [];
  const sizeAttrs = opts.responsive
    ? `width="100%" style="max-width: ${width}px;"`
    : `width="${width}" height="${height}"`;
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" id="${esc(id)}" class="concept-map" ${sizeAttrs} viewBox="0 0 ${width} ${height}" role="img" aria-label="Concept map">`,
  );
  out.push(
    `<defs><marker id="${esc(arrowId)}" viewBox="0 0 10 10" refX="${num(10 - (inset * 10) / a)}" refY="5" markerWidth="${a}" markerHeight="${a}" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L10,5L0,10z" fill="${esc(
      theme.edgeStroke,
    )}"/></marker></defs>`,
  );
  if (theme.background && theme.background !== "transparent" && theme.background !== "none") {
    out.push(`<rect width="${width}" height="${height}" fill="${esc(theme.background)}"/>`);
  }

  out.push(`<g class="relations" fill="none" stroke="${esc(theme.edgeStroke)}" stroke-width="${theme.edgeStrokeWidth}">`);
  for (const e of laid.edges) {
    const pts = e.arrow ? shortenEnd(e.points, inset) : e.points;
    const marker = e.arrow ? ` marker-end="url(#${esc(arrowId)})"` : "";
    out.push(`<path data-from="${e.from}" data-to="${e.to}" d="${smoothPath(pts)}"${marker}/>`);
  }
  out.push(`</g>`);

  out.push(`<g class="relation-labels">`);
  for (const e of laid.edges) {
    if (!e.lines.length) continue;
    out.push(
      `<g><rect x="${num(e.labelX - e.labelWidth / 2)}" y="${num(e.labelY - e.labelHeight / 2)}" width="${num(
        e.labelWidth,
      )}" height="${num(e.labelHeight)}" fill="${esc(theme.edgeLabelBackground)}" rx="2"/>${textBlock(
        e.lines,
        e.labelX,
        e.labelY,
        theme.edgeFontSize,
        theme.edgeText,
        theme,
      )}</g>`,
    );
  }
  out.push(`</g>`);

  out.push(`<g class="concepts">`);
  for (const n of laid.nodes) {
    if (n.kind === "fork") {
      if (theme.forkStyle === "circle") {
        out.push(
          `<circle class="fork" cx="${num(n.x)}" cy="${num(n.y)}" r="${theme.forkRadius}" fill="${esc(
            theme.forkFill,
          )}" stroke="${esc(theme.nodeStroke)}" stroke-width="${theme.nodeStrokeWidth}"/>`,
        );
      }
      continue;
    }
    out.push(
      `<g class="concept" data-id="${n.id}"><title>${esc(n.label)}</title><rect x="${num(n.x - n.width / 2)}" y="${num(
        n.y - n.height / 2,
      )}" width="${n.width}" height="${n.height}" rx="${theme.nodeRadius}" fill="${esc(theme.nodeFill)}" stroke="${esc(
        theme.nodeStroke,
      )}" stroke-width="${theme.nodeStrokeWidth}"/>${textBlock(n.lines, n.x, n.y, theme.fontSize, theme.nodeText, theme)}</g>`,
    );
  }
  out.push(`</g>`);
  out.push(`</svg>`);
  return out.join("\n");
}
