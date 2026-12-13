/**
 * Layout with dagre, the layered graph layout that mermaid's flowcharts use.
 * A three-way relation becomes a tiny junction node: the source concept
 * runs into it and the labelled branches leave from it.
 */
import dagre from "@dagrejs/dagre";
import type { ConceptKind, ConceptMap, Direction } from "./parser.js";
import { wrapText, type Font, type TextMeasurer } from "./measure.js";
import type { Theme } from "./themes.js";

export interface Point {
  x: number;
  y: number;
}

export interface LaidOutNode {
  id: string;
  kind: "concept" | "fork";
  /** For a concept: whether it is a class (a set) or an object. */
  conceptKind?: ConceptKind;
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
  /** Index into the map's relations of the relation this edge draws. */
  relation: number;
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

/** Maps up to this many concepts use the theme's spacing as it is. */
const SPACING_FREE_CONCEPTS = 10;
/** Extra spacing for each concept beyond that, as a fraction of the theme's spacing. */
const SPACING_GROWTH = 0.03;
/** The most the spacing grows, as a multiple of the theme's spacing. */
const SPACING_MAX_SCALE = 1.8;

/**
 * How much to stretch the gaps between nodes and ranks. Crowded maps get more room, so their
 * many edges and labels stay readable; small maps keep the theme's spacing.
 */
export function spacingScale(conceptCount: number): number {
  const extra = Math.max(0, conceptCount - SPACING_FREE_CONCEPTS) * SPACING_GROWTH;
  return Math.min(SPACING_MAX_SCALE, 1 + extra);
}

export function layoutMap(
  map: ConceptMap,
  theme: Theme,
  measure: TextMeasurer,
  fallbackDirection: Direction = "LR",
): LaidOutMap {
  const direction = map.direction ?? fallbackDirection;
  const nodeFont: Font = { family: theme.fontFamily, size: theme.fontSize, weight: theme.fontWeight };
  const edgeFont: Font = { family: theme.fontFamily, size: theme.edgeFontSize, weight: theme.fontWeight };

  const spread = spacingScale(map.concepts.length);
  const g = new dagre.graphlib.Graph({ multigraph: true });
  g.setGraph({
    rankdir: direction === "TD" ? "TB" : "LR",
    nodesep: theme.nodeSpacing * spread,
    ranksep: theme.rankSpacing * spread,
    edgesep: 12 * spread,
    marginx: theme.margin,
    marginy: theme.margin,
  });
  g.setDefaultEdgeLabel(() => ({}));

  const nodeLines = new Map<string, string[]>();
  const labels = new Map<string, string>();
  const conceptKinds = new Map<string, ConceptKind>();

  for (const c of map.concepts) {
    const lines = wrapText(c.label, theme.nodeMaxTextWidth, nodeFont, measure);
    const textWidth = Math.max(...lines.map((l) => measure(l, nodeFont)));
    const textHeight = lines.length * theme.fontSize * LINE_HEIGHT;
    nodeLines.set(c.id, lines);
    labels.set(c.id, c.label);
    conceptKinds.set(c.id, c.kind);
    g.setNode(c.id, {
      width: Math.ceil(textWidth + 2 * theme.nodePaddingX),
      height: Math.ceil(textHeight + 2 * theme.nodePaddingY),
    });
  }

  const edgeLines = new Map<string, string[]>();
  const edgeMeta = new Map<string, { from: string; to: string; label: string; arrow: boolean; relation: number }>();
  let edgeCount = 0;

  let relation = 0;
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
    edgeMeta.set(id, { from, to, label, arrow, relation });
    g.setEdge(from, to, { width, height, labelpos: "c", minlen: 1 }, id);
  };

  const forkIds = new Set<string>();
  /** Each fork's branch edge ids, in the order the sentence gives them. */
  const forkBranches = new Map<string, string[]>();
  map.relations.forEach((rel, i) => {
    relation = i;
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
    forkBranches.set(
      fork,
      rel.branches.map((b) => {
        addEdge(fork, b.to, b.label, true);
        return `e${edgeCount - 1}`;
      }),
    );
  });

  dagre.layout(g, {
    customOrder: (lg, order) => {
      // dagre's own crossing minimisation first, then make every fork's branches leave in
      // sentence order: left to right in TD, top to bottom in LR.
      (order as (g: dagre.graphlib.Graph) => void)(lg);
      const locked = new Map<string, Set<string>>();
      const sentenceOrder = () =>
        forkBranches.forEach((edgeIds, fork) => orderBranches(lg, fork, edgeIds, locked));
      sentenceOrder();
      improveOrder(lg, locked, sentenceOrder);
    },
  });

  const nodes: LaidOutNode[] = g.nodes().map((id) => {
    const n = g.node(id);
    return {
      id,
      kind: forkIds.has(id) ? "fork" : "concept",
      conceptKind: conceptKinds.get(id),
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
      relation: meta.relation,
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

/**
 * In dagre's internal layered graph, put a fork's branches in the given order on every rank
 * they pass through. Each branch is a chain of dummy nodes (one per rank, one of them carrying
 * the label) ending at its target. Within each rank the branches swap among the positions they
 * already hold, so nothing else on the rank moves. Lower `order` is left in TD, top in LR.
 */
function orderBranches(
  lg: dagre.graphlib.Graph,
  fork: string,
  edgeIds: string[],
  locked: Map<string, Set<string>>,
): void {
  if (!lg.hasNode(fork)) return;
  type Internal = { rank: number; order: number; dummy?: string };
  const node = (v: string) => lg.node(v) as unknown as Internal;
  /** rank → the node each branch occupies there, by branch index. */
  const byRank = new Map<number, { branch: number; v: string }[]>();
  edgeIds.forEach((name, branch) => {
    let v = fork;
    const seen = new Set<string>();
    for (;;) {
      // An edge dagre reversed to break a cycle doesn't leave the fork; leave it be.
      const e = (lg.outEdges(v) ?? []).find((o) => o.name === name);
      if (!e || seen.has(e.w)) break;
      seen.add(e.w);
      const { rank, dummy } = node(e.w);
      if (!byRank.has(rank)) byRank.set(rank, []);
      byRank.get(rank)!.push({ branch, v: e.w });
      if (!locked.has(e.w)) locked.set(e.w, new Set());
      locked.get(e.w)!.add(fork);
      if (!dummy) break; // reached the target concept
      v = e.w;
    }
  });
  for (const entries of byRank.values()) {
    if (entries.length < 2) continue;
    const slots = entries.map((x) => node(x.v).order).sort((a, b) => a - b);
    entries
      .sort((a, b) => a.branch - b.branch)
      .forEach((x, i) => (node(x.v).order = slots[i]));
  }
}

/**
 * The transpose step of Gansner et al.'s dot, which dagre leaves out: walk every rank and swap
 * neighbours whenever that removes crossings with the ranks either side, until nothing improves.
 * dagre's barycentre sweeps leave easy crossings behind, most visibly two edges leaving one
 * concept and crossing on their way to their targets. Two nodes on branches of the same fork
 * (dummies or targets) never swap, so the sentence order `orderBranches` set survives.
 */
function transpose(lg: dagre.graphlib.Graph, locked: Map<string, Set<string>>): void {
  type Internal = { rank: number; order: number };
  const node = (v: string) => lg.node(v) as unknown as Internal;
  const ranks: string[][] = [];
  for (const v of lg.nodes()) {
    const { rank } = node(v);
    if (typeof rank !== "number") continue;
    (ranks[rank] ??= []).push(v);
  }
  for (const r of ranks) r?.sort((a, b) => node(a).order - node(b).order);

  /** Neighbour orders of `v` on the rank above and below, one entry per edge, with weights. */
  const neighbours = (v: string) => {
    const up: [number, number][] = [];
    const down: [number, number][] = [];
    const rank = node(v).rank;
    for (const e of [...(lg.inEdges(v) ?? []), ...(lg.outEdges(v) ?? [])]) {
      const w = e.v === v ? e.w : e.v;
      const n = node(w);
      const weight = (lg.edge(e) as { weight?: number })?.weight ?? 1;
      if (n.rank === rank - 1) up.push([n.order, weight]);
      else if (n.rank === rank + 1) down.push([n.order, weight]);
    }
    return { up, down };
  };
  /** Crossings among the edges of u and v when u sits left of v. */
  const crossings = (u: string, v: string) => {
    const a = neighbours(u);
    const b = neighbours(v);
    let c = 0;
    for (const side of ["up", "down"] as const)
      for (const [x, wx] of a[side]) for (const [y, wy] of b[side]) if (x > y) c += wx * wy;
    return c;
  };

  for (let pass = 0, improved = true; improved && pass < 20; pass++) {
    improved = false;
    for (const rank of ranks) {
      if (!rank) continue;
      for (let i = 0; i + 1 < rank.length; i++) {
        const u = rank[i];
        const v = rank[i + 1];
        const fu = locked.get(u);
        const fv = locked.get(v);
        if (fu && fv && [...fu].some((f) => fv.has(f))) continue;
        if (crossings(v, u) < crossings(u, v)) {
          rank[i] = v;
          rank[i + 1] = u;
          node(u).order = i + 1;
          node(v).order = i;
          improved = true;
        }
      }
    }
  }
}

/** Total weighted crossings between all adjacent ranks. */
function totalCrossings(lg: dagre.graphlib.Graph): number {
  type Internal = { rank: number; order: number };
  const node = (v: string) => lg.node(v) as unknown as Internal;
  const byRank = new Map<number, [number, number, number][]>();
  for (const e of lg.edges()) {
    const a = node(e.v);
    const b = node(e.w);
    if (Math.abs(a.rank - b.rank) !== 1) continue;
    const [top, bot] = a.rank < b.rank ? [a, b] : [b, a];
    const w = (lg.edge(e) as { weight?: number })?.weight ?? 1;
    if (!byRank.has(top.rank)) byRank.set(top.rank, []);
    byRank.get(top.rank)!.push([top.order, bot.order, w]);
  }
  let c = 0;
  for (const es of byRank.values())
    for (let i = 0; i < es.length; i++)
      for (let j = i + 1; j < es.length; j++) {
        const [a1, b1, w1] = es[i];
        const [a2, b2, w2] = es[j];
        if ((a1 - a2) * (b1 - b2) < 0) c += w1 * w2;
      }
  return c;
}

/**
 * dot's ordering loop on top of dagre's result: transpose, then alternate barycentre sweeps
 * down and up, each followed by restoring the forks' sentence order and a transpose, keeping
 * the ordering with fewest crossings. Every candidate has the forks' branches in sentence order.
 */
function improveOrder(
  lg: dagre.graphlib.Graph,
  locked: Map<string, Set<string>>,
  sentenceOrder: () => void,
): void {
  type Internal = { rank: number; order: number };
  const node = (v: string) => lg.node(v) as unknown as Internal;
  const snapshot = () => new Map(lg.nodes().map((v) => [v, node(v).order]));
  transpose(lg, locked);
  let best = snapshot();
  let bestCC = totalCrossings(lg);
  const ranks: string[][] = [];
  for (const v of lg.nodes()) {
    const { rank } = node(v);
    if (typeof rank === "number") (ranks[rank] ??= []).push(v);
  }
  for (let i = 0, since = 0; since < 6 && bestCC > 0 && i < 40; i++, since++) {
    const down = i % 2 === 0;
    const seq = down ? ranks.map((_, r) => r).slice(1) : ranks.map((_, r) => r).reverse().slice(1);
    for (const r of seq) {
      const rank = ranks[r];
      if (!rank) continue;
      const from = down ? r - 1 : r + 1;
      const bary = new Map<string, number>();
      for (const v of rank) {
        const es = down ? lg.inEdges(v) ?? [] : lg.outEdges(v) ?? [];
        const ns = es.map((e) => node(down ? e.v : e.w)).filter((n) => n.rank === from);
        bary.set(v, ns.length ? ns.reduce((s, n) => s + n.order, 0) / ns.length : node(v).order);
      }
      const sorted = [...rank].sort((a, b) => bary.get(a)! - bary.get(b)! || node(a).order - node(b).order);
      sorted.forEach((v, k) => (node(v).order = k));
      ranks[r] = sorted;
    }
    sentenceOrder();
    for (const rank of ranks) rank?.sort((a, b) => node(a).order - node(b).order);
    transpose(lg, locked);
    const cc = totalCrossings(lg);
    if (cc < bestCC) {
      bestCC = cc;
      best = snapshot();
      since = 0;
    }
  }
  for (const [v, o] of best) node(v).order = o;
}

function centre(g: dagre.graphlib.Graph, id: string): Point {
  const n = g.node(id);
  return { x: n.x, y: n.y };
}

export { LINE_HEIGHT };
