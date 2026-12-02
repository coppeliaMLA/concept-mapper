# concept-mapper

Concept maps from plain sentences. A small library, CLI and browser bundle in the spirit of
mermaid, but with one job: drawing concept maps as described in
[Glasseye's Semi-supervised section](https://www.glasseye.ink/i/156295648/semi-supervised).

A concept map is regulated by a single rule: **the node–edge–node sequence of labels reads as a
sentence in the direction of the arrow.** So the syntax is just the sentence, with the relation
wrapped in `=…=`:

```
Tensorflow =implements= deep neural nets
Tensorflow =was developed by= Google
```

renders as

```
              implements
           ┌────────────▶ deep neural nets
Tensorflow ┤
           └────────────▶ Google
            was developed by
```

Layout uses [dagre](https://github.com/dagrejs/dagre), the layered layout behind mermaid's
flowcharts, so diagrams look familiar.

## Syntax

| Line                               | Meaning                                                     |
| ---------------------------------- | ----------------------------------------------------------- |
| `A =causes= B`                     | an arrow from A to B labelled "causes"                      |
| `X =processes= Y =for= Z`          | a three-way relation: X forks to Y ("processes") and Z ("for") |
| `X =for= Z =processes= Y`          | the same three-way relation, written the other way round    |
| `A == B`                           | an unlabelled arrow                                         |
| `A`                                | a concept on its own                                        |
| `direction TD` / `direction LR`    | top down / left to right (default LR)                       |
| `TD` / `LR` as the first line      | the same, shorter                                           |
| `%% anything`                      | a comment, on its own line or after a sentence              |

- Concepts are identified by their text, so writing the same name twice refers to the same
  concept (whitespace is collapsed; case matters).
- A leading article is dropped from each concept name, so `a sample space =is a= set` draws a
  node labelled "sample space", and "the set" and "set" are the same concept. A concept that is
  only "A" is kept as it is.
- A name used both singular and plural is one concept: `Docker =manages= containers` and
  `a container =bundles= software` share a node labelled "container(s)" ("box" and "boxes" make
  "box(es)"). A plural whose singular never appears keeps its name.
- A line with more than two relations, `A =r= B =s= C =t= D`, forks to every concept after the
  first.
- `graph LR` / `flowchart TD` are accepted as directions too, so mermaid habits don't break.
- Syntax errors report every bad line with its line number.

The three-way relation is drawn as a forking line: one stem from X splits into labelled branches,
in the order the sentence gives them (top to bottom in LR, left to right in TD).
To draw the article's small circle at the junction instead, set `forkStyle: "circle"` in the theme.

## CLI

```sh
npm install -g concept-mapper            # or: npx concept-mapper …

concept-mapper map.concept -o map.svg
concept-mapper map.concept -t dark -d TD > map.svg
cat map.concept | concept-mapper -b transparent > map.svg
concept-mapper notes.md -o build/notes.md   # renders every ```conceptmap block to build/notes-N.svg
```

| Option                  | Meaning                                                           |
| ----------------------- | ----------------------------------------------------------------- |
| `-o, --output FILE`     | Output file (default stdout). For Markdown input, the rewritten `.md` |
| `-t, --theme NAME`      | `default`, `classic`, `dark`, `forest`, `ocean`, `sepia`, `mono`  |
| `--theme-file FILE`     | JSON of theme values applied on top of `--theme`                  |
| `-d, --direction DIR`   | `LR` or `TD` when the source doesn't say                          |
| `-b, --background COL`  | Background colour, or `transparent`                               |
| `--fixed-size`          | Fixed width/height instead of a responsive SVG                    |
| `--list-themes`         | List the built-in themes                                          |

## Library

```ts
import { render, parse, themes } from "concept-mapper";

const svg = render("X =processes= Y =for= Z", {
  theme: "ocean",                       // or a full/partial Theme object
  themeVariables: { nodeRadius: 6 },    // overrides, e.g. rounded corners
  direction: "TD",                      // used when the source has no direction line
  id: "map-1",                          // id prefix, when several maps share a page
});
```

`render` returns an SVG string. It works in Node and in browsers. In browsers text is measured
with a canvas; in Node it uses Helvetica metrics (pass `measureText` to supply your own).

Each parsed concept lists the `names` it was written as (articles dropped), and each relation
has its `sentence` with the `=` signs removed ("A file is a abstract object"). In the SVG, concept
groups carry `data-id` and relation paths and labels carry `data-relation` (the relation's index),
so a host can attach behaviour, as the Obsidian plugin does to open notes.

Lower-level pieces are exported too: `parse` (source → `ConceptMap`), `layoutMap` (→ positioned
nodes and edge points), `toSvg`, `resolveTheme`, `themes`.

## Browser

```html
<pre class="conceptmap">
Tensorflow =implements= deep neural nets
Tensorflow =was developed by= Google
</pre>

<script src="concept-mapper.min.js"></script>
<script>conceptMapper.initialize({ theme: "default" });</script>
```

`initialize` renders every `.conceptmap` element on load; `conceptMapper.run({ querySelector })`
renders on demand. The bundle is `dist/concept-mapper.min.js` (also importable as
`concept-mapper/browser`). See `examples/browser.html`.

## Themes

| Theme     | Look                                                   |
| --------- | ------------------------------------------------------ |
| `default` | grey boxes on white, like the Glasseye diagrams        |
| `classic` | mermaid's lavender                                     |
| `dark`    | for dark pages                                         |
| `forest`  | greens                                                 |
| `ocean`   | blues                                                  |
| `sepia`   | warm paper, serif type                                 |
| `mono`    | black on white, for print                              |

A theme is a plain object (see `Theme` in `src/themes.ts`): colours, fonts, padding, spacing,
arrow size and fork style. Any value can be overridden with `themeVariables` or `--theme-file`.
Values go straight into SVG attributes, so `var(--my-colour)` works when the SVG is inlined in a
page. The Obsidian plugin uses this to follow the vault's theme.

`nodeSpacing` and `rankSpacing` are the gaps for a small map. Maps with more than 10 concepts get
more room: the gaps grow by 3% for each extra concept, up to 1.8× at 37 concepts or more.

## Development

```sh
npm install
npm test             # vitest
npm run build        # dist/ (ESM + types, CLI, browser bundle)
npm run examples     # renders examples/*.concept in every theme to examples/out/
```

## Used by

- [obsidian-concept-mapper](../obsidian-concept-mapper): renders ```` ```conceptmap ```` blocks
  in Obsidian.
