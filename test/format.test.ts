import { describe, expect, it } from "vitest";
import { formatSource, formatMarkdown } from "../src/format.js";

describe("formatSource", () => {
  it("sorts by first concept, then second, ignoring case", () => {
    expect(formatSource("b =r= c\nB =r= a\na =r= z\n")).toBe("a =r= z\nB =r= a\nb =r= c\n");
  });

  it("ignores leading articles and merges plurals", () => {
    const src = ["the zebra =eats= grass", "containers =hold= things", "a dog =is a= mammal", "a container =has= a lid"].join("\n");
    expect(formatSource(src)).toBe(
      ["a container =has= a lid", "containers =hold= things", "a dog =is a= mammal", "the zebra =eats= grass"].join("\n"),
    );
  });

  it("sorts by later concepts in forks, shorter lines first", () => {
    const src = "X =a= Z =b= B\nX =a= Z\nX =a= Y =b= C\nX";
    expect(formatSource(src)).toBe("X\nX =a= Y =b= C\nX =a= Z\nX =a= Z =b= B");
  });

  it("breaks ties by relation, then original order", () => {
    expect(formatSource("A =b= B\nA =a= B\nA =a= B %% dup")).toBe("A =a= B\nA =a= B %% dup\nA =b= B");
  });

  it("keeps directions and header comments on top and moves comments with their statement", () => {
    const src = ["%% title", "", "direction TD", "", "%% about b", "b =r= c", "", "a =r= b", "%% trailing"].join("\n");
    expect(formatSource(src)).toBe(
      ["%% title", "", "direction TD", "", "a =r= b", "%% about b", "b =r= c", "%% trailing"].join("\n"),
    );
  });

  it("keeps CRLF line endings", () => {
    expect(formatSource("b\r\na\r\n")).toBe("a\r\nb\r\n");
  });
});

describe("formatMarkdown", () => {
  it("sorts only conceptmap blocks", () => {
    const md = ["# Notes", "", "```conceptmap", "b =r= c", "a =r= b", "```", "", "```text", "b", "a", "```", ""].join("\n");
    expect(formatMarkdown(md)).toBe(
      ["# Notes", "", "```conceptmap", "a =r= b", "b =r= c", "```", "", "```text", "b", "a", "```", ""].join("\n"),
    );
  });
});
