import { describe, expect, it } from "vitest";
import { render, layoutMap, parse, resolveTheme, themeNames, approximateMeasurer } from "../src/index.js";
import { spacingScale } from "../src/layout.js";

describe("layout", () => {
  it("lays out left to right by default and top down on request", () => {
    const lr = layoutMap(parse("A =r= B"), resolveTheme(), approximateMeasurer);
    const [a, b] = lr.nodes;
    expect(b.x).toBeGreaterThan(a.x);
    expect(Math.abs(b.y - a.y)).toBeLessThan(1);

    const td = layoutMap(parse("TD\nA =r= B"), resolveTheme(), approximateMeasurer);
    expect(td.nodes[1].y).toBeGreaterThan(td.nodes[0].y);
  });

  it("spaces nodes more generously in crowded maps", () => {
    expect(spacingScale(5)).toBe(1);
    expect(spacingScale(10)).toBe(1);
    expect(spacingScale(20)).toBeCloseTo(1.3);
    expect(spacingScale(200)).toBe(1.8);

    // The same A → B pair, with and without 30 unrelated concepts around it.
    const gap = (src: string) => {
      const laid = layoutMap(parse(src), resolveTheme(), approximateMeasurer);
      const [a, b] = laid.nodes;
      return b.x - b.width / 2 - (a.x + a.width / 2);
    };
    const extras = Array.from({ length: 30 }, (_, i) => `N${i}`).join("\n");
    expect(gap(`A =r= B\n${extras}`)).toBeGreaterThan(gap("A =r= B"));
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

  it("orders a fork's branches as the sentence does: left to right in TD, top down in LR", () => {
    // Without the constraint dagre puts "a" after "b" here to avoid a crossing.
    const sources = [
      "Z =q= Q\nX =a= P =b= Q",
      "P =k= Q\nQ =m= R\nX =a= R =b= P =c= Q",
      "X =for= Z =processes= Y",
    ];
    for (const dir of ["LR", "TD"] as const) {
      for (const src of sources) {
        const laid = layoutMap(parse(`${dir}\n${src}`), resolveTheme(), approximateMeasurer);
        const fork = laid.nodes.find((n) => n.kind === "fork")!;
        const branches = laid.edges.filter((e) => e.from === fork.id);
        const labels = src.split("\n").at(-1)!.match(/=([^=]*)=/g)!.map((l) => l.slice(1, -1));
        expect(branches.map((e) => e.label)).toEqual(labels);
        const across = branches.map((e) => (dir === "TD" ? e.labelX : e.labelY));
        expect(across).toEqual([...across].sort((a, b) => a - b));
      }
    }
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

describe("crossing reduction", () => {
  // dagre alone crosses two of N1's outgoing edges on their way to N2 and N3 here.
  const src = [
    "N6 =r0= N5", "N11 =r1= N8", "N6 =r2= N10", "N7 =r3= N10", "N1 =r4= N2", "N8 =r5= N1",
    "N1 =r6= N3", "N0 =r7= N4", "N0 =r8= N8", "N11 =r9= N2", "N2 =r10= N3", "N10 =r11= N7",
    "N1 =r12= N8", "N5 =r14= N1", "N7 =r15= N10", "N7 =r16= N11", "N6 =r17= N1",
  ].join("\n");

  it("keeps edges fanning out from one concept from crossing each other", () => {
    const laid = layoutMap(parse(src), resolveTheme(), approximateMeasurer);
    const pos = new Map(laid.nodes.map((n) => [n.id, n]));
    for (const e of laid.edges)
      for (const f of laid.edges) {
        if (e === f || e.from !== f.from || e.to === f.to) continue;
        const [te, tf] = [pos.get(e.to)!, pos.get(f.to)!];
        if (Math.abs(te.x - tf.x) > 1 || e.labelY >= f.labelY) continue;
        expect(te.y, `${e.label} / ${f.label}`).toBeLessThan(tf.y);
      }
  });

  it("still gives a fork's branches in sentence order", () => {
    // Branch targets that the crossing reduction would otherwise like to swap.
    const forked = `${src}\nN9 =a= N2 =b= N3 =c= N8`;
    for (const dir of ["LR", "TD"] as const) {
      const laid = layoutMap(parse(forked), resolveTheme(), approximateMeasurer, dir);
      const pos = new Map(laid.nodes.map((n) => [n.label, n]));
      const across = (id: string) => (dir === "TD" ? pos.get(id)!.x : pos.get(id)!.y);
      const along = (id: string) => (dir === "TD" ? pos.get(id)!.y : pos.get(id)!.x);
      const targets = ["N2", "N3", "N8"];
      for (let i = 0; i < targets.length; i++)
        for (let j = i + 1; j < targets.length; j++)
          if (Math.abs(along(targets[i]) - along(targets[j])) < 1)
            expect(across(targets[i])).toBeLessThan(across(targets[j]));
    }
  });
});

describe("render", () => {
  it("rounds the corners of classes and keeps objects sharp", () => {
    const svg = render("Fido =is a= dog");
    expect(svg).toMatch(/class="concept object"[^>]*><title>Fido<\/title><rect [^>]*rx="0"/);
    expect(svg).toMatch(/class="concept class"[^>]*><title>dog<\/title><rect [^>]*rx="10"/);
    expect(render("Fido =is a= dog", { themeVariables: { classRadius: 4 } })).toContain('rx="4"');
  });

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

  it("finds the point on the drawn curve nearest a label position", async () => {
    const { nearestOnBasis } = await import("../src/render.js");
    // A sharp detour: the curve cuts the corner at (100, 100), well short of it.
    const route = [{ x: 0, y: 0 }, { x: 100, y: 100 }, { x: 200, y: 0 }];
    const at = nearestOnBasis(route, { x: 100, y: 100 });
    expect(at.x).toBeCloseTo(100, 1);
    expect(at.y).toBeCloseTo(100 * (2 / 3), 0); // the basis curve's apex
  });

  it("tags relation paths and labels with their relation index", () => {
    const svg = render("A =r= B\nX =processes= Y =for= Z", { measureText: approximateMeasurer });
    expect(svg.match(/<path [^>]*data-relation="0"/g)).toHaveLength(1);
    expect(svg.match(/<path [^>]*data-relation="1"/g)).toHaveLength(3); // stem and two branches
    expect(svg.match(/class="relation-label" data-relation="1"/g)).toHaveLength(2);
  });
});
