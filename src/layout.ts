/**
 * Layout with dagre, the layered graph layout that mermaid's flowcharts use.
 * A three-way relation becomes a tiny junction node: the source concept
 * runs into it and the labelled branches leave from it.
 */
import dagre from "@dagrejs/dagre";
import type { ConceptMap, Direction } from "./parser.js";
import { wrapText, type Font, type TextMeasurer } from "./measure.js";
import type { Theme } from "./themes.js";

export interface Point {
  x: number;
  y: number;
}

export interface LaidOutNode {
  id: string;
  kind: "concept" | "fork";
  label: string;
  lines: string[];
  /** Centre. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LaidOutEdge {
  id: string;
  from: string;
  to: string;
  label: string;
  lines: string[];
  points: Point[];
  /** Label box centre and size; zero size when unlabelled. */
  labelX: number;
  labelY: number;
  labelWidth: number;
  labelHeight: number;
  arrow: boolean;
}

export interface LaidOutMap {
  direction: Direction;
  width: number;
  height: number;
  nodes: LaidOutNode[];
  edges: LaidOutEdge[];
}

const LINE_HEIGHT = 1.25;
const EDGE_LABEL_PAD_X = 4;
const EDGE_LABEL_PAD_Y = 2;

export function layoutMap(
  map: ConceptMap,
  theme: Theme,
  measure: TextMeasurer,
  fallbackDirection: Direction = "LR",
): LaidOutMap {
  const direction = map.direction ?? fallbackDirection;
  const nodeFont: Font = { family: theme.fontFamily, size: theme.fontSize, weight: theme.fontWeight };
  const edgeFont: Font = { family: theme.fontFamily, size: theme.edgeFontSize, weight: theme.fontWeight };

  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({
    rankdir: direction === "TD" ? "TB" : "LR",
    nodesep: theme.nodeSpacing,
    ranksep: theme.rankSpacing,
    edgesep: 12,
    marginx: theme.margin,
    marginy: theme.margin,
  });
  g.setDefaultEdgeLabel(() => ({}));

  const nodeLines = new Map<string, string[]>();
  const labels = new Map<string, string>();

  for (const c of map.concepts) {
    const lines = wrapText(c.label, theme.nodeMaxTextWidth, nodeFont, measure);
    const textWidth = Math.max(...lines.map((l) => measure(l, nodeFont)));
    const textHeight = lines.length * theme.fontSize * LINE_HEIGHT;
    nodeLines.set(c.id, lines);
    labels.set(c.id, c.label);
    g.setNode(c.id, {
      width: Math.ceil(textWidth + 2 * theme.nodePaddingX),
      height: Math.ceil(textHeight + 2 * theme.nodePaddingY),
    });
  }

  const edgeLines = new Map<string, string[]>();
  const edgeMeta = new Map<string, { from: string; to: string; label: string; arrow: boolean }>();
  let edgeCount = 0;

  const addEdge = (from: string, to: string, label: string, arrow: boolean) => {
    const id = `e${edgeCount++}`;
    const lines = label ? wrapText(label, theme.edgeMaxTextWidth, edgeFont, measure) : [];
    const width = lines.length
      ? Math.ceil(Math.max(...lines.map((l) => measure(l, edgeFont))) + 2 * EDGE_LABEL_PAD_X)
      : 0;
    const height = lines.length
      ? Math.ceil(lines.length * theme.edgeFontSize * LINE_HEIGHT + 2 * EDGE_LABEL_PAD_Y)
      : 0;
    edgeLines.set(id, lines);
    edgeMeta.set(id, { from, to, label, arrow });
    g.setEdge(from, to, { width, height, labelpos: "c", minlen: 1 }, id);
  };

  const forkIds = new Set<string>();
  map.relations.forEach((rel, i) => {
    if (rel.branches.length === 1) {
      const b = rel.branches[0];
      addEdge(rel.from, b.to, b.label, true);
      return;
    }
    const fork = `f${i}`;
    forkIds.add(fork);
    const size = theme.forkStyle === "circle" ? theme.forkRadius * 2 : 2;
    g.setNode(fork, { width: size, height: size });
    addEdge(rel.from, fork, "", theme.forkStyle === "circle");
    for (const b of rel.branches) addEdge(fork, b.to, b.label, true);
  });

  dagre.layout(g);

  const nodes: LaidOutNode[] = g.nodes().map((id) => {
    const n = g.node(id);
    return {
      id,
      kind: forkIds.has(id) ? "fork" : "concept",
      label: labels.get(id) ?? "",
      lines: nodeLines.get(id) ?? [],
      x: n.x,
      y: n.y,
      width: n.width,
      height: n.height,
    };
  });

  const edges: LaidOutEdge[] = g.edges().map((e) => {
    const id = e.name as string;
    const data = g.edge(e) as dagre.GraphEdge & { x?: number; y?: number; width?: number; height?: number };
    const meta = edgeMeta.get(id)!;
    const points = data.points.map((p) => ({ x: p.x, y: p.y }));
    // In "line" style the fork has no visible shape: meet exactly at its centre.
    if (theme.forkStyle === "line") {
      if (forkIds.has(meta.to)) points[points.length - 1] = centre(g, meta.to);
      if (forkIds.has(meta.from)) points[0] = centre(g, meta.from);
    }
    return {
      id,
      from: meta.from,
      to: meta.to,
      label: meta.label,
      lines: edgeLines.get(id) ?? [],
      points,
      labelX: data.x ?? 0,
      labelY: data.y ?? 0,
      labelWidth: data.width ?? 0,
      labelHeight: data.height ?? 0,
      arrow: meta.arrow,
    };
  });

  const graph = g.graph();
  return {
    direction,
    width: Math.ceil(graph.width ?? 0),
    height: Math.ceil(graph.height ?? 0),
    nodes,
    edges,
  };
}

function centre(g: dagre.graphlib.Graph, id: string): Point {
  const n = g.node(id);
  return { x: n.x, y: n.y };
}

export { LINE_HEIGHT };
