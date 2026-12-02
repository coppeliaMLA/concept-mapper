/**
 * Themes are plain objects of colours and sizes, so a custom theme is just
 * a partial override of a built-in one. Any value is written straight into
 * SVG attributes, so CSS colours and `var(--x)` references both work when
 * the SVG is inlined into a page.
 */
export interface Theme {
  name: string;
  /** Diagram background. `transparent` draws none. */
  background: string;
  fontFamily: string;
  /** Concept label size, px. */
  fontSize: number;
  /** Relation label size, px. */
  edgeFontSize: number;
  fontWeight: string;

  nodeFill: string;
  nodeStroke: string;
  nodeStrokeWidth: number;
  nodeText: string;
  /** Corner radius of object boxes (single things); 0 is sharp. */
  nodeRadius: number;
  /** Corner radius of class boxes (sets of things). */
  classRadius: number;
  /** Space between label text and box edge, px. */
  nodePaddingX: number;
  nodePaddingY: number;
  /** Labels wrap beyond this width, px. */
  nodeMaxTextWidth: number;

  edgeStroke: string;
  edgeStrokeWidth: number;
  edgeText: string;
  /** Box behind relation labels so they stay readable over lines. */
  edgeLabelBackground: string;
  edgeMaxTextWidth: number;
  arrowSize: number;

  /** How a three-way relation splits: a plain fork, or the article's small circle. */
  forkStyle: "line" | "circle";
  forkFill: string;
  forkRadius: number;

  /** Gap between concepts in the same rank, px (mermaid nodeSpacing). */
  nodeSpacing: number;
  /** Gap between ranks, px (mermaid rankSpacing). */
  rankSpacing: number;
  /** Space around the whole diagram, px. */
  margin: number;
}

const base: Theme = {
  name: "default",
  background: "#ffffff",
  fontFamily: "Helvetica, Arial, sans-serif",
  fontSize: 16,
  edgeFontSize: 14,
  fontWeight: "normal",

  nodeFill: "#eeeeee",
  nodeStroke: "#999999",
  nodeStrokeWidth: 1,
  nodeText: "#1f1f1f",
  nodeRadius: 0,
  classRadius: 10,
  nodePaddingX: 22,
  nodePaddingY: 16,
  nodeMaxTextWidth: 180,

  edgeStroke: "#555555",
  edgeStrokeWidth: 1.4,
  edgeText: "#1f1f1f",
  edgeLabelBackground: "#ffffff",
  edgeMaxTextWidth: 160,
  arrowSize: 9,

  forkStyle: "line",
  forkFill: "#eeeeee",
  forkRadius: 8,

  nodeSpacing: 40,
  rankSpacing: 60,
  margin: 16,
};

const define = (overrides: Partial<Theme> & { name: string }): Theme => ({ ...base, ...overrides });

export const themes: Record<string, Theme> = {
  /** Grey boxes on white, as in the Glasseye diagrams. */
  default: base,

  /** Mermaid's familiar lavender look. */
  classic: define({
    name: "classic",
    fontFamily: '"trebuchet ms", verdana, arial, sans-serif',
    nodeFill: "#ECECFF",
    nodeStroke: "#9370DB",
    nodeText: "#333333",
    edgeStroke: "#333333",
    edgeText: "#333333",
    edgeLabelBackground: "#e8e8e8",
    forkFill: "#ECECFF",
  }),

  dark: define({
    name: "dark",
    background: "#1e1f22",
    nodeFill: "#2b2d31",
    nodeStroke: "#7a7f8a",
    nodeText: "#e8e8ea",
    edgeStroke: "#a9adb5",
    edgeText: "#e8e8ea",
    edgeLabelBackground: "#1e1f22",
    forkFill: "#2b2d31",
  }),

  forest: define({
    name: "forest",
    nodeFill: "#cde498",
    nodeStroke: "#13540c",
    nodeText: "#173d0e",
    edgeStroke: "#2f5d24",
    edgeText: "#173d0e",
    edgeLabelBackground: "#ffffff",
    forkFill: "#cde498",
  }),

  ocean: define({
    name: "ocean",
    background: "#f7fbff",
    nodeFill: "#dcecfb",
    nodeStroke: "#2f6fb2",
    nodeText: "#12324f",
    edgeStroke: "#4b6a87",
    edgeText: "#12324f",
    edgeLabelBackground: "#f7fbff",
    forkFill: "#dcecfb",
  }),

  sepia: define({
    name: "sepia",
    background: "#fbf6ec",
    fontFamily: "Georgia, 'Times New Roman', serif",
    nodeFill: "#f1e4c8",
    nodeStroke: "#8b6b3e",
    nodeText: "#3b2f1e",
    edgeStroke: "#7a5f3a",
    edgeText: "#3b2f1e",
    edgeLabelBackground: "#fbf6ec",
    forkFill: "#f1e4c8",
  }),

  /** Black on white, for print and for pasting into documents. */
  mono: define({
    name: "mono",
    nodeFill: "#ffffff",
    nodeStroke: "#000000",
    nodeStrokeWidth: 1.2,
    nodeText: "#000000",
    edgeStroke: "#000000",
    edgeStrokeWidth: 1.2,
    edgeText: "#000000",
    forkFill: "#ffffff",
  }),
};

export type ThemeName = keyof typeof themes;

export function themeNames(): string[] {
  return Object.keys(themes);
}

/**
 * Resolve a theme name or object, then apply overrides.
 * Unknown names throw, listing the ones that exist.
 */
export function resolveTheme(theme: string | Partial<Theme> = "default", overrides?: Partial<Theme>): Theme {
  let resolved: Theme;
  if (typeof theme === "string") {
    const found = themes[theme];
    if (!found) {
      throw new Error(`Unknown theme "${theme}". Available: ${themeNames().join(", ")}`);
    }
    resolved = found;
  } else {
    resolved = { ...base, ...theme };
  }
  return overrides ? { ...resolved, ...overrides } : resolved;
}
