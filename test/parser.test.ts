import { describe, expect, it } from "vitest";
import { parse, ConceptMapSyntaxError } from "../src/parser.js";

const labelOf = (m: ReturnType<typeof parse>, id: string) => m.concepts.find((c) => c.id === id)!.label;

describe("parse", () => {
  it("reads the article's first diagram", () => {
    const m = parse("Tensorflow =implements= deep neural nets\nTensorflow =was developed by= Google");
    expect(m.concepts.map((c) => c.label)).toEqual(["Tensorflow", "deep neural nets", "Google"]);
    expect(m.relations).toHaveLength(2);
    expect(m.relations[1].branches[0]).toEqual({ label: "was developed by", to: "c2" });
  });

  it("treats a two-relation line as a fork from the first concept", () => {
    const a = parse("X =processes= Y =for= Z");
    const b = parse("X =for= Z =processes= Y");
    const describe = (m: ReturnType<typeof parse>) =>
      m.relations.map((r) => ({
        from: labelOf(m, r.from),
        branches: r.branches.map((br) => `${br.label}->${labelOf(m, br.to)}`).sort(),
      }));
    expect(describe(a)).toEqual([{ from: "X", branches: ["for->Z", "processes->Y"] }]);
    expect(describe(a)).toEqual(describe(b));
  });

  it("allows wider forks", () => {
    const m = parse("A =r= B =s= C =t= D");
    expect(m.relations[0].branches).toHaveLength(3);
  });

  it("reads directions", () => {
    expect(parse("TD\nA =r= B").direction).toBe("TD");
    expect(parse("direction LR\nA =r= B").direction).toBe("LR");
    expect(parse("direction: top-down\nA =r= B").direction).toBe("TD");
    expect(parse("graph TB\nA =r= B").direction).toBe("TD");
    expect(parse("A =r= B").direction).toBeUndefined();
  });

  it("treats a bare TD after content as a concept", () => {
    const m = parse("A =r= B\nTD");
    expect(m.direction).toBeUndefined();
    expect(m.concepts.map((c) => c.label)).toContain("TD");
  });

  it("does not mistake concepts starting with 'graph' for directives", () => {
    const m = parse("Graph theory =studies= networks\nGraph databases");
    expect(m.concepts.map((c) => c.label)).toEqual(["Graph theory", "networks", "Graph databases"]);
  });

  it("skips comments and blank lines, collapses whitespace, dedupes", () => {
    const m = parse("%% comment\n\n  X   y  =is   a=  C\nX y =is a= C\n");
    expect(m.concepts.map((c) => c.label)).toEqual(["X y", "C"]);
    expect(m.relations).toHaveLength(1);
    expect(m.relations[0].branches[0].label).toBe("is a");
  });

  it("merges singular and plural names into one node labelled name(s)", () => {
    const m = parse(
      "Docker =builds and manages= containers\n" +
        "a container =bundles= software =and= data =and= configuration files\n" +
        "configuration file =is a= file\nbox =holds= boxes\nDocker =builds and manages= container",
    );
    expect(m.concepts.map((c) => c.label)).toEqual([
      "Docker", "container(s)", "software", "data", "configuration file(s)", "file", "box(es)",
    ]);
    expect(m.relations[0].branches[0].to).toBe(m.relations[1].from);
    // The repeated Docker sentence names the same edge, so it isn't drawn twice.
    expect(m.relations).toHaveLength(4);
  });

  it("leaves a plural alone when its singular never appears", () => {
    const m = parse("Docker =builds= containers\nprocess =has= threads");
    expect(m.concepts.map((c) => c.label)).toEqual(["Docker", "containers", "process", "threads"]);
  });

  it("drops a leading article from concept names", () => {
    const m = parse("a sample space =is a= set\nThe set =has an= element\nAn  element\nsample space");
    expect(m.concepts.map((c) => c.label)).toEqual(["sample space", "set", "element"]);
    expect(m.relations[0].branches[0].label).toBe("is a");
    expect(m.relations[1].branches[0].label).toBe("has an");
  });

  it("keeps a concept that is only an article-like word", () => {
    const m = parse("A =r= the\nThe A =s= Another thing");
    expect(m.concepts.map((c) => c.label)).toEqual(["A", "the", "Another thing"]);
  });

  it("strips trailing comments", () => {
    const m = parse("direction TD   %% top down\nA =r= B %% note");
    expect(m.direction).toBe("TD");
    expect(m.concepts.map((c) => c.label)).toEqual(["A", "B"]);
  });

  it("supports unlabelled arrows and standalone concepts", () => {
    const m = parse("A == B\nLonely");
    expect(m.relations[0].branches[0].label).toBe("");
    expect(m.concepts.map((c) => c.label)).toEqual(["A", "B", "Lonely"]);
  });

  it.each([
    ["A =r B", /Unmatched/],
    ["=r= B", /starts with a relation/],
    ["A =r=", /ends with a relation/],
    ["A =r= =s= B", /Two relations in a row/],
    ["direction sideways", /Unknown direction/],
  ])("rejects %s", (src, message) => {
    expect(() => parse(src)).toThrow(ConceptMapSyntaxError);
    expect(() => parse(src)).toThrow(message);
  });

  it("reports every bad line with its number", () => {
    try {
      parse("A =r= B\nC =x\nD =y");
      expect.unreachable();
    } catch (e) {
      expect((e as ConceptMapSyntaxError).issues.map((i) => i.line)).toEqual([2, 3]);
    }
  });
});

describe("names for linking", () => {
  it("records every name a concept was written as, without articles", () => {
    const map = parse("Docker =manages= containers\na container =bundles= software\nthe software");
    const byLabel = Object.fromEntries(map.concepts.map((c) => [c.label, c.names]));
    expect(byLabel["container(s)"].sort()).toEqual(["container", "containers"]);
    expect(byLabel["software"]).toEqual(["software"]);
  });

  it("keeps each relation's sentence with the = signs removed", () => {
    const map = parse("A file =is a= abstract object %% note\nX =processes= Y =for= Z\nP == Q");
    expect(map.relations.map((r) => r.sentence)).toEqual([
      "A file is a abstract object",
      "X processes Y for Z",
      "P Q",
    ]);
  });
});
