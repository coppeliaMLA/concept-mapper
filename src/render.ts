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

type Segment = { from: Point; c1: Point; c2: Point; to: Point; straight?: boolean };

/**
 * d3's curveBasis, the curve mermaid uses for flowchart edges, as cubic Béziers (a straight
 * piece is a cubic with its controls on the line). It is a B-spline, so it is smooth but does
 * not pass exactly through dagre's points; `toSvg` moves each relation label onto it.
 */
function basisSegments(points: Point[]): Segment[] {
  const line = (a: Point, b: Point): Segment => ({
    from: a,
    c1: { x: (2 * a.x + b.x) / 3, y: (2 * a.y + b.y) / 3 },
    c2: { x: (a.x + 2 * b.x) / 3, y: (a.y + 2 * b.y) / 3 },
    to: b,
    straight: true,
  });
  if (points.length < 2) return [];
  if (points.length === 2) return [line(points[0], points[1])];
  const segs: Segment[] = [];
  let p0 = points[0];
  let p1 = points[1];
  let at: Point = { x: (5 * p0.x + p1.x) / 6, y: (5 * p0.y + p1.y) / 6 };
  segs.push(line(p0, at));
  const bezier = (p: Point) => {
    const to = { x: (p0.x + 4 * p1.x + p.x) / 6, y: (p0.y + 4 * p1.y + p.y) / 6 };
    segs.push({
      from: at,
      c1: { x: (2 * p0.x + p1.x) / 3, y: (2 * p0.y + p1.y) / 3 },
      c2: { x: (p0.x + 2 * p1.x) / 3, y: (p0.y + 2 * p1.y) / 3 },
      to,
    });
    at = to;
  };
  for (let i = 2; i < points.length; i++) {
    bezier(points[i]);
    p0 = p1;
    p1 = points[i];
  }
  bezier(p1);
  segs.push(line(at, p1));
  return segs;
}

/** The SVG path for an edge's route, drawn as d3's curveBasis. */
export function basisPath(points: Point[]): string {
  if (points.length === 0) return "";
  const p = (q: Point) => `${num(q.x)},${num(q.y)}`;
  if (points.length < 3) return `M${points.map(p).join("L")}`;
  const segs = basisSegments(points);
  return `M${p(segs[0].from)}${segs
    .map((s) => (s.straight ? `L${p(s.to)}` : `C${p(s.c1)},${p(s.c2)},${p(s.to)}`))
    .join("")}`;
}

function bezierAt(s: Segment, t: number): Point {
  const u = 1 - t;
  const a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t;
  return {
    x: a * s.from.x + b * s.c1.x + c * s.c2.x + d * s.to.x,
    y: a * s.from.y + b * s.c1.y + c * s.c2.y + d * s.to.y,
  };
}

/** The point on the drawn curve through `points` nearest to `target`. */
export function nearestOnBasis(points: Point[], target: Point): Point {
  const segs = basisSegments(points);
  if (segs.length === 0) return target;
  const dist = (q: Point) => (q.x - target.x) ** 2 + (q.y - target.y) ** 2;
  // Coarse sampling, then a few rounds of narrowing around the best sample.
  const STEPS = 32;
  let best = { seg: 0, t: 0, d: Infinity };
  segs.forEach((s, seg) => {
    for (let i = 0; i <= STEPS; i++) {
      const d = dist(bezierAt(s, i / STEPS));
      if (d < best.d) best = { seg, t: i / STEPS, d };
    }
  });
  let step = 1 / STEPS;
  for (let round = 0; round < 12; round++) {
    step /= 2;
    for (const t of [best.t - step, best.t + step]) {
      if (t < 0 || t > 1) continue;
      const d = dist(bezierAt(segs[best.seg], t));
      if (d < best.d) best = { ...best, t, d };
    }
  }
  return bezierAt(segs[best.seg], best.t);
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

  const routes = laid.edges.map((e) => (e.arrow ? shortenEnd(e.points, inset) : e.points));

  out.push(`<g class="relations" fill="none" stroke="${esc(theme.edgeStroke)}" stroke-width="${theme.edgeStrokeWidth}">`);
  laid.edges.forEach((e, i) => {
    const pts = routes[i];
    const marker = e.arrow ? ` marker-end="url(#${esc(arrowId)})"` : "";
    out.push(`<path data-from="${e.from}" data-to="${e.to}" data-relation="${e.relation}" d="${basisPath(pts)}"${marker}/>`);
  });
  out.push(`</g>`);

  out.push(`<g class="relation-labels">`);
  laid.edges.forEach((e, i) => {
    if (!e.lines.length) return;
    // dagre's label point is on the route, but the basis curve only passes near it: centre the
    // label on the nearest point of the line as drawn.
    const at = nearestOnBasis(routes[i], { x: e.labelX, y: e.labelY });
    out.push(
      `<g class="relation-label" data-relation="${e.relation}"><rect x="${num(at.x - e.labelWidth / 2)}" y="${num(at.y - e.labelHeight / 2)}" width="${num(
        e.labelWidth,
      )}" height="${num(e.labelHeight)}" fill="${esc(theme.edgeLabelBackground)}" rx="2"/>${textBlock(
        e.lines,
        at.x,
        at.y,
        theme.edgeFontSize,
        theme.edgeText,
        theme,
      )}</g>`,
    );
  });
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
      `<g class="concept ${n.conceptKind === "class" ? "class" : "object"}" data-id="${n.id}"><title>${esc(n.label)}</title><rect x="${num(n.x - n.width / 2)}" y="${num(
        n.y - n.height / 2,
      )}" width="${n.width}" height="${n.height}" rx="${n.conceptKind === "class" ? theme.classRadius : theme.nodeRadius}" fill="${esc(theme.nodeFill)}" stroke="${esc(
        theme.nodeStroke,
      )}" stroke-width="${theme.nodeStrokeWidth}"/>${textBlock(n.lines, n.x, n.y, theme.fontSize, theme.nodeText, theme)}</g>`,
    );
  }
  out.push(`</g>`);
  out.push(`</svg>`);
  return out.join("\n");
}
