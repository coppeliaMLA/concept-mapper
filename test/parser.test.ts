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

describe("merging singular and plural", () => {
  const labels = (src: string) => parse(src).concepts.map((c) => c.label);
  it("merges irregular plurals as well as -s and -es", () => {
    expect(labels("hypothesis =predicts= hypotheses")).toEqual(["hypothesis/hypotheses"]);
    expect(labels("a datum =is part of= data")).toEqual(["datum/data"]);
    expect(labels("dependency =of= dependencies")).toEqual(["dependency/dependencies"]);
    expect(labels("deep neural net =and= deep neural nets")).toEqual(["deep neural net(s)"]);
    expect(labels("process =runs= processes")).toEqual(["process(es)"]);
  });
  it("does not merge a singular word ending in s", () => {
    expect(labels("lens =and= len")).toEqual(["lens", "len"]);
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

describe("classes and objects", () => {
  const kinds = (src: string) => Object.fromEntries(parse(src).concepts.map((c) => [c.label, c.kind]));

  it("makes a concept with 'a' or 'an' a class, before the name or ending the relation", () => {
    expect(kinds("a random variable =is an= F-measurable function\nX =has= an Event")).toEqual({
      "random variable": "class",
      "F-measurable function": "class",
      X: "object",
      Event: "class",
    });
    expect(kinds("X =a= Y\nP =ha= Q")).toMatchObject({ Y: "class", Q: "object" });
  });

  it("makes a bare singular an object: names, mass and abstract nouns", () => {
    expect(kinds("maximum likelihood estimation =estimates= the parameter\nTensorflow =uses= software")).toEqual({
      "maximum likelihood estimation": "object",
      parameter: "object",
      Tensorflow: "object",
      software: "object",
    });
    expect(kinds("A =points to= B")).toEqual({ A: "object", B: "object" });
  });

  it("makes a plural a class", () => {
    expect(kinds("a sample space =contains= outcomes\nTensorflow =implements= deep neural nets")).toEqual({
      "sample space": "class",
      outcomes: "class",
      Tensorflow: "object",
      "deep neural nets": "class",
    });
    expect(kinds("Docker =manages= containers\na container =bundles= software")["container(s)"]).toBe("class");
    expect(kinds("box =holds= boxes").box).toBeUndefined();
    expect(kinds("box =holds= boxes")["box(es)"]).toBe("class");
  });

  it("does not take words that merely end in s as plurals", () => {
    expect(
      kinds("statistics =uses= regression analysis =for= process\nBayes =wrote= famous\nthe lens =has= consensus"),
    ).toEqual({
      statistics: "object",
      "regression analysis": "object",
      process: "object",
      Bayes: "object",
      famous: "object",
      lens: "object",
      consensus: "object",
    });
    expect(kinds("X =has= bias =and= chaos =and= software =and= series")).toEqual({
      X: "object",
      bias: "object",
      chaos: "object",
      software: "object",
      series: "object",
    });
  });

  it("recognises irregular plurals", () => {
    expect(kinds("X =uses= criteria =for= phenomena\nY =has= children =and= hypotheses =and= data")).toEqual({
      X: "object",
      criteria: "class",
      phenomena: "class",
      Y: "object",
      children: "class",
      hypotheses: "class",
      data: "class",
    });
  });

  it("reads a concept's number from the verb after it", () => {
    expect(kinds("data =is= information\nmeans =are= ends\nlens =focuses= light")).toMatchObject({
      data: "object",
      means: "class",
      lens: "object",
    });
    expect(kinds("X =uses= lens\nlens =focuses= light").lens).toBe("object");
    expect(kinds("X =uses= data\ndata =is= information").data).toBe("object");
    // A plural verb on any line wins.
    expect(kinds("data =is= information\ndata =are stored in= warehouse").data).toBe("class");
    // Adverbs are skipped; prepositions and past tenses say nothing.
    expect(kinds("data =often is= noise").data).toBe("object");
    expect(kinds("data =as= evidence\ncriteria =developed by= Y")).toMatchObject({ data: "class", criteria: "class" });
  });

  it("uses 'kind of', 'instance of' and similar relations", () => {
    expect(kinds("dog =is a kind of= mammal\nFido =is an instance of= hound")).toEqual({
      dog: "class",
      mammal: "class",
      Fido: "object",
      hound: "class",
    });
    expect(kinds("X =is a member of= club =and a subset of= Y")).toEqual({ X: "object", club: "class", Y: "class" });
  });

  it("treats a concept as a class when lines disagree", () => {
    expect(kinds("the dog =chases= cats\nFido =is a= dog")).toMatchObject({ dog: "class" });
    expect(kinds("a dog =chases= cats\nFido =chases= the dog")).toMatchObject({ dog: "class" });
    expect(kinds("Google =owns= the dog\nthe dog =likes= Google")).toEqual({ Google: "object", dog: "object" });
  });
});
