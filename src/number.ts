/**
 * Grammatical number: whether a concept name is singular or plural. A plural concept is a class
 * (a set of things), so this feeds the class/object rule in the parser.
 *
 * Three sources, strongest first:
 *
 * 1. The verb of the relation after the concept: `data =are stored in= warehouse` makes "data"
 *    plural, `lens =focuses= light` makes "lens" singular.
 * 2. The word itself, through the pluralize package's rules, irregular plurals ("criteria",
 *    "children") and uncountable nouns ("software", "information").
 * 3. A few corrections of our own for singular words that end in "s".
 */
import pluralize from "pluralize";

export type GrammaticalNumber = "singular" | "plural";

/** Singular words ending in "s" that pluralize reads as plurals. */
const SINGULAR_S_WORDS = new Set([
  "alias", "asbestos", "atlas", "bias", "canvas", "chaos", "cosmos", "ethos", "gas", "kudos",
  "lens", "logos", "pancreas", "pathos", "thermos",
]);
/** Endings of singular words: "process", "corpus", "analysis", "statistics", "famous". */
const SINGULAR_ENDING = /(?:ss|us|is|ics|ous)$/;

const lastWord = (name: string) => name.split(" ").pop() ?? "";

/** The number of a concept name judged from its last word alone, if the word says. */
export function wordNumber(name: string): GrammaticalNumber | undefined {
  const word = lastWord(name);
  // A capitalised word is a name ("Bayes", "Docker"), not a plural.
  if (!/^\p{Ll}/u.test(word)) return undefined;
  const lower = word.toLowerCase();
  if (SINGULAR_S_WORDS.has(lower) || SINGULAR_ENDING.test(lower)) return "singular";
  const plural = pluralize.isPlural(lower);
  const singular = pluralize.isSingular(lower);
  if (plural && !singular) return "plural";
  if (singular && !plural) return "singular";
  return undefined; // uncountable or either: "software", "series"
}

const SINGULAR_VERBS = new Set(["is", "was", "has", "does", "isn't", "wasn't", "hasn't", "doesn't"]);
const PLURAL_VERBS = new Set(["are", "were", "have", "do", "aren't", "weren't", "haven't", "don't"]);
/** Adverbs that may come before the verb: `=often uses=`. Words ending in "ly" are skipped too. */
const ADVERBS = new Set([
  "also", "always", "often", "never", "still", "only", "sometimes", "now", "then", "not",
  "thus", "therefore", "hence", "even", "just", "already", "seldom", "rarely", "usually",
]);
/** Words ending in "s" that are not verbs, so say nothing about number. */
const NOT_VERBS = new Set([
  "as", "across", "towards", "besides", "versus", "vs", "plus", "minus", "unless", "whereas",
  "its", "his", "hers", "ours", "theirs", "this", "us", "afterwards", "upwards", "downwards",
  "backwards", "forwards", "sideways", "perhaps",
]);

/**
 * The number of a relation's subject, read from the relation's verb: "is", "has" and other
 * verbs ending in "s" ("implements", "focuses") are singular; "are", "were", "have" plural.
 * A past tense ("developed"), a preposition ("for") or a base form, which might be either,
 * says nothing.
 */
export function verbNumber(relation: string): GrammaticalNumber | undefined {
  const words = relation.toLowerCase().split(/\s+/).filter(Boolean);
  const verb = words.find((w) => !ADVERBS.has(w) && !w.endsWith("ly"));
  if (verb === undefined) return undefined;
  if (SINGULAR_VERBS.has(verb)) return "singular";
  if (PLURAL_VERBS.has(verb)) return "plural";
  if (NOT_VERBS.has(verb) || !/^[a-z]+s$/.test(verb) || /(?:ss|us|is)$/.test(verb)) return undefined;
  return "singular";
}

/**
 * The singular of a plural concept name, changing only its last word:
 * "deep neural nets" → "deep neural net", "hypotheses" → "hypothesis". Undefined when the name
 * is not plural by its form.
 */
export function singularOf(name: string): string | undefined {
  if (wordNumber(name) !== "plural") return undefined;
  const word = lastWord(name);
  const singular = pluralize.singular(word);
  if (singular === word) return undefined;
  return name.slice(0, name.length - word.length) + singular;
}

/**
 * The label for a concept written both singular and plural: "container(s)", "box(es)", and
 * for other plurals the two forms of the last word, "hypothesis/hypotheses".
 */
export function mergedLabel(singular: string, plural: string): string {
  if (plural.startsWith(singular)) return `${singular}(${plural.slice(singular.length)})`;
  const word = lastWord(plural);
  return `${singular}/${word}`;
}
