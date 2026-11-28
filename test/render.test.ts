import { describe, expect, it } from "vitest";
import { render, layoutMap, parse, resolveTheme, themeNames, approximateMeasurer } from "../src/index.js";

describe("layout", () => {
  it("lays out left to right by default and top down on request", () => {
    const lr = layoutMap(parse("A =r= B"), resolveTheme(), approximateMeasurer);
    const [a, b] = lr.nodes;
    expect(b.x).toBeGreaterThan(a.x);
    expect(Math.abs(b.y - a.y)).toBeLessThan(1);

    const td = layoutMap(parse("TD\nA =r= B"), resolveTheme(), approximateMeasurer);
    expect(td.nodes[1].y).toBeGreaterThan(td.nodes[0].y);
  });

  it("uses the fallback direction only when the source has none", () => {
    const theme = resolveTheme();
    expect(layoutMap(parse("A =r= B"), theme, approximateMeasurer, "TD").direction).toBe("TD");
    expect(layoutMap(parse("LR\nA =r= B"), theme, approximateMeasurer, "TD").direction).toBe("LR");
  });

  it("draws a three-way relation as a junction with an unarrowed stem", () => {
    const laid = layoutMap(parse("X =processes= Y =for= Z"), resolveTheme(), approximateMeasurer);
    const fork = laid.nodes.find((n) => n.kind === "fork")!;
    expect(fork).toBeDefined();
    const stem = laid.edges.find((e) => e.to === fork.id)!;
    expect(stem.arrow).toBe(false);
    expect(stem.points.at(-1)).toEqual({ x: fork.x, y: fork.y });
    const branches = laid.edges.filter((e) => e.from === fork.id);
    expect(branches.map((e) => e.label).sort()).toEqual(["for", "processes"]);
    expect(branches.every((e) => e.arrow && e.points[0].x === fork.x)).toBe(true);
  });

  it("wraps long concept labels", () => {
    const laid = layoutMap(
      parse("A very long concept name that will certainly need to wrap =r= B"),
      resolveTheme(),
      approximateMeasurer,
    );
    expect(laid.nodes[0].lines.length).toBeGreaterThan(1);
  });
});

describe("render", () => {
  it("produces an SVG with every concept and relation label", () => {
    const svg = render("Tensorflow =implements= deep neural nets\nTensorflow =was developed by= Google");
    expect(svg.startsWith("<svg")).toBe(true);
    for (const text of ["Tensorflow", "deep neural nets", "Google", "implements", "was developed by"]) {
      expect(svg).toContain(`>${text}</tspan>`);
    }
    expect(svg.match(/marker-end/g)).toHaveLength(2);
  });

  it("escapes markup in labels", () => {
    const svg = render("<b>&co =likes= \"quotes\"");
    expect(svg).toContain("&lt;b&gt;&amp;co");
    expect(svg).not.toContain("<b>");
  });

  it("renders in every built-in theme", () => {
    for (const theme of themeNames()) {
      expect(render("A =r= B =s= C", { theme })).toContain(resolveTheme(theme).nodeFill);
    }
  });

  it("applies theme variables and a transparent background", () => {
    const svg = render("A =r= B", { themeVariables: { nodeFill: "#abcdef", background: "transparent" } });
    expect(svg).toContain('fill="#abcdef"');
    expect(svg).not.toMatch(/<rect width="\d+" height="\d+" fill=/);
  });

  it("draws the fork circle only in circle style", () => {
    expect(render("X =a= Y =b= Z")).not.toContain("<circle");
    expect(render("X =a= Y =b= Z", { themeVariables: { forkStyle: "circle" } })).toContain("<circle");
  });

  it("uses the given id so several maps can share a page", () => {
    const svg = render("A =r= B", { id: "map-7" });
    expect(svg).toContain('id="map-7"');
    expect(svg).toContain('url(#map-7-arrow)');
  });

  it("rejects unknown themes", () => {
    expect(() => render("A =r= B", { theme: "nope" })).toThrow(/Unknown theme/);
  });
});

describe("basisPath", () => {
  it("draws mermaid's basis curve from the first point to the last", async () => {
    const { basisPath } = await import("../src/render.js");
    const d = basisPath([{ x: 0, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 60 }]);
    expect(d.startsWith("M0,0L10,0C")).toBe(true);
    expect(d.endsWith("L60,60")).toBe(true);
  });
});
