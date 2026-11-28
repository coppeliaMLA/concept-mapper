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
 * d3's curveBasis, the curve mermaid uses for flowchart edges. It is a
 * B-spline, so it is smooth but does not pass exactly through dagre's
 * points: a relation label can sit slightly off its line.
 */
export function basisPath(points: Point[]): string {
  if (points.length === 0) return "";
  if (points.length < 3) return `M${points.map((p) => `${num(p.x)},${num(p.y)}`).join("L")}`;
  let d = "";
  let x0 = 0, y0 = 0, x1 = 0, y1 = 0;
  const bezier = (x: number, y: number) => {
    d += `C${num((2 * x0 + x1) / 3)},${num((2 * y0 + y1) / 3)},${num((x0 + 2 * x1) / 3)},${num(
      (y0 + 2 * y1) / 3,
    )},${num((x0 + 4 * x1 + x) / 6)},${num((y0 + 4 * y1 + y) / 6)}`;
  };
  points.forEach(({ x, y }, i) => {
    if (i === 0) d += `M${num(x)},${num(y)}`;
    else if (i === 2) {
      d += `L${num((5 * x0 + x1) / 6)},${num((5 * y0 + y1) / 6)}`;
      bezier(x, y);
    } else if (i > 2) bezier(x, y);
    x0 = x1; y0 = y1; x1 = x; y1 = y;
  });
  bezier(x1, y1);
  d += `L${num(x1)},${num(y1)}`;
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
    out.push(`<path data-from="${e.from}" data-to="${e.to}" d="${basisPath(pts)}"${marker}/>`);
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
