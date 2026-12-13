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

![Tensorflow implements deep neural nets; Tensorflow was developed by Google](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/tensorflow.svg)

Layout uses [dagre](https://github.com/dagrejs/dagre), the layered layout behind mermaid's
flowcharts, so diagrams look familiar. On top of dagre's ordering it runs the transpose step of
Graphviz's dot (swapping neighbours while that removes crossings), so edges fanning out from one
concept don't cross on the way to their targets.

## Installation

Node 18 or later.

**As a library**, in your project:

```sh
npm install concept-mapper
```

Then `import { render } from "concept-mapper"` (see [Library](#library)).

**The CLI**:

```sh
npm install -g concept-mapper
concept-mapper --help
```

or run it without installing: `npx concept-mapper map.concept -o map.svg`.

**In the browser**, load the bundle from a CDN:

```html
<script src="https://cdn.jsdelivr.net/npm/concept-mapper/dist/concept-mapper.min.js"></script>
```

or copy `node_modules/concept-mapper/dist/concept-mapper.min.js` next to your page (see
[Browser](#browser)).

To work on concept-mapper itself, see [Development](#development).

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
  "box(es)", "hypothesis" and "hypotheses" make "hypothesis/hypotheses"). A plural whose singular never appears keeps its name.
- Every concept is a **class** (a set of things, drawn with rounded corners) or an **object**
  (a single thing, drawn with sharp corners). A concept is a class when the sentence counts it,
  as English does for countable nouns:
  - "a" or "an", before the name or ending the relation: `a random variable`,
    `X =is an= F-measurable function`;
  - a plural: `outcomes`, `criteria`, `children`, or "container" and "containers" merged. Words
    are judged with [pluralize](https://github.com/plurals/pluralize), so irregular plurals count
    and uncountable nouns ("software", "information") don't. Words ending in "ss", "us", "is",
    "ics" or "ous" ("process", "analysis", "statistics"), a few others such as "lens" and "bias",
    and capitalised words ("Bayes") are singular. The verb after a line's first concept settles
    its number when it shows it: `data =are stored in= warehouse` makes "data" plural,
    `data =is= information` and `lens =focuses= light` singular. A plural verb on any line wins;
  - after a relation ending "kind of", "type of", "sort of", "subclass of", "subtype of",
    "subset of", "instance of", "member of", "element of" or "example of"; and before one
    starting "is a kind of", "are a type of", "is a subclass of" and so on, so
    `dog =is a kind of= mammal` makes both classes.

  Everything else is an object: a name (`Google`), a mass or abstract noun
  (`maximum likelihood estimation`), or a concept with "the". A concept that is a class on any
  line is a class everywhere.
- A line with more than two relations, `A =r= B =s= C =t= D`, forks to every concept after the
  first.
- `graph LR` / `flowchart TD` are accepted as directions too, so mermaid habits don't break.
- Syntax errors report every bad line with its line number.

The three-way relation is drawn as a forking line: one stem from X splits into labelled branches,
in the order the sentence gives them (top to bottom in LR, left to right in TD).
To draw the article's small circle at the junction instead, set `forkStyle: "circle"` in the theme.

![X processes Y for Z](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/three-way.svg)

## Examples

These are in `examples/`, drawn with the default theme.

A readable list of propositions, with no arrows to write: each one points the way the sentence
reads.

```
Docker =builds= images
Docker =runs= containers
containers =are running instances of= images
images =are built from= Dockerfiles
Docker Hub =is a= registry
a registry =stores= images
Kubernetes =schedules= containers
Kubernetes =was developed by= Google
```

![Docker concept map](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/docker.svg)

Relations with more than two concepts fork, with the branches in the order of the sentence, so it
can be read off the map:

```
Docker =builds an= image =from a= Dockerfile =and a= build context
Kubernetes =schedules= containers =onto= nodes
```

![Forking relations](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/docker-relations.svg)

Leading articles are dropped, so a concept can be the subject of one sentence and the object of
another:

```
a Dockerfile =lists the steps for building an= image
an image =is stored in a= registry
an image =is a template for a= container
a container =runs on a= host
the host =runs the= Docker daemon
Docker Hub =is a= registry
```

![Articles dropped from concept names](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/docker-articles.svg)

A name used in the singular in one sentence and the plural in another is one concept:

```
Kubernetes =manages= pods
a pod =groups= containers
a container =is a running instance of an= image
images =are stored in= registries
Docker Hub =is a= registry
nodes =run= pods
```

![Singular and plural merged](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/kubernetes-plurals.svg)

Classes (rounded) and objects (sharp): an "is a" between two classes means something different
from an "is a" between an object and a class.

```
Docker Hub =is a= public registry
Amazon ECR =is a= private registry
a public registry =is a kind of= registry
a private registry =is a kind of= registry
an image =is stored in a= registry
ubuntu:24.04 =is an= image
Docker Hub =hosts= ubuntu:24.04
```

![Classes and objects](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/registries-classes.svg)

Because the arrow follows the sentence, the active and passive voices give different maps.
`Google =developed= Kubernetes`:

![Active voice](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/active.svg)

and `Kubernetes =was developed by= Google`:

![Passive voice](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/passive.svg)

Maps can get satisfyingly complicated: here is probability and statistical inference
(`examples/probability.concept`, 40 sentences).

![Probability and statistical inference](https://raw.githubusercontent.com/coppeliaMLA/concept-mapper/main/docs/probability.svg)

<details>
<summary>Source</summary>

```
a sample space =is a= set
an event space =is a= set
an event space =is a σ-algebra on a= sample space
a sample space =is the set of all the possible= outcomes =of an= experiment
an outcome =has an= information content
information content =is the negative log of the probability of an= outcome
a probability measure =is a= function
a probability measure =maps an= event space =onto a = subset of the real numbers between 0 and 1
a probability triple =is made up of a= sample space =and an= event space =and a= probability measure
a probability distribution =is a= function
a probability mass function =maps the values of a= random variable =onto a= subset of the real numbers between 0 and 1
a continuous distribution =is a= probability distribution
a continuous distribution =has a= probability density function
a discrete distribution =has a= probability mass function
a normal distribution =is a= continuous distribution
a binomial distribution =is a= discrete distribution
a binomial distribution =is approximated for large n by a= normal distribution
a discrete distribution =is a= probability distribution
a random variable =maps a= sample space =onto a subset of the= real numbers
a random variable =is an= F-measurable function
an F-measurable function =is a= function
the real numbers =are a= set
a sample =is a series of realisations of a= random variable
a sample mean =describes a= sample
a sample mean =has a= sampling distribution =that is approximated for large n by a= normal distribution
an estimator =estimates an= expected value =or a= population parameter
an estimator =is a= random variable
Shannon entropy =measures the expected= information content =of a= random variable
information content =is measured in= bits
Kullback–Leibler divergence =measures how far an approximation diverges from the true= probability distribution
Kullback–Leibler divergence =is equivalent to= cross-entropy =minus= Shannon entropy
a model parameter =is a= fixed but unknown quantity
a population parameter =is usually a= fixed but unknown quantity
maximum likelihood estimation =is an= optimisation method
maximum likelihood estimation =finds the values of the = model parameters =that maximise the= log likelihood function
the Fisher information =is the negation of the= expected value =of the second derivative of the= log likelihood function
the expected value =is the probability-weighted average of all possible values of a= random variable
an expected value =is a= real number
expectation =is a= function
expectation =maps a= probability distribution =onto an= expected value
```

</details>

## Playground

Try it at <https://coppeliaMLA.github.io/concept-mapper/>: type sentences on the left and see the map
on the right. Download it as SVG or PNG, and copy a link that holds the map, theme and direction
(compressed into the URL fragment, so nothing is stored on a server).

The page is `site/index.html`. `npm run site` builds it with the browser bundle into `_site/`, and
`.github/workflows/pages.yml` deploys it to GitHub Pages on every push to `main`.

## CLI

Install it as in [Installation](#installation), then:

```sh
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
| `-f, --format`          | Sort the statements instead of rendering (see below)              |
| `-w, --write`           | With `--format`, rewrite the input file in place                  |

### Formatting

`concept-mapper --format` sorts a map's statements: by first concept, then second, and so on.
Concepts compare as node names do, without a leading article and with singular and plural merged,
so `a container =has= a lid` and `containers =hold= things` sit together. Ties fall to the relation
labels. Direction lines move to the top; a comment line moves with the statement after it. Blank
lines between statements are dropped. For a Markdown file, every ```` ```conceptmap ```` block is
sorted and the rest is left alone.

```sh
concept-mapper --format map.concept          # sorted map to stdout
concept-mapper --format -w notes.md          # sort every conceptmap block in place
```

`formatSource(source)` and `formatMarkdown(markdown)` do the same from the library.

## Library

```ts
import { render, parse, themes } from "concept-mapper";

const svg = render("X =processes= Y =for= Z", {
  theme: "ocean",                       // or a full/partial Theme object
  themeVariables: { classRadius: 6 },   // overrides, e.g. less rounded class corners
  direction: "TD",                      // used when the source has no direction line
  id: "map-1",                          // id prefix, when several maps share a page
});
```

`render` returns an SVG string. It works in Node and in browsers. In browsers text is measured
with a canvas; in Node it uses Helvetica metrics (pass `measureText` to supply your own).

Each parsed concept lists the `names` it was written as (articles dropped) and its `kind`
(`"class"` or `"object"`), and each relation
has its `sentence` with the `=` signs removed ("A file is a abstract object"). In the SVG, concept
groups carry `data-id` and the class `class` or `object`, and relation paths and labels carry `data-relation` (the relation's index),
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
arrow size and fork style. `classRadius` (10) rounds class boxes; `nodeRadius` (0) is the
corner radius of object boxes. Any value can be overridden with `themeVariables` or `--theme-file`.
Values go straight into SVG attributes, so `var(--my-colour)` works when the SVG is inlined in a
page. The Obsidian plugin uses this to follow the vault's theme.

`nodeSpacing` and `rankSpacing` are the gaps for a small map. Maps with more than 10 concepts get
more room: the gaps grow by 3% for each extra concept, up to 1.8× at 37 concepts or more.

## Development

```sh
git clone https://github.com/coppeliaMLA/concept-mapper.git
cd concept-mapper
npm install          # also builds dist/
```

Running the tests needs Node 22.12 or later (vitest's requirement); the package itself runs on
Node 18.

```sh
npm test             # vitest
npm run build        # dist/ (ESM + types, CLI, browser bundle)
npm run examples     # renders examples/*.concept in every theme to examples/out/
```

The images in this README are in `docs/`, drawn from `examples/`. After a change to the look,
regenerate them:

```sh
for f in tensorflow three-way docker docker-relations docker-articles kubernetes-plurals \
         registries-classes active passive probability; do
  node dist/cli.js examples/$f.concept --fixed-size -o docs/$f.svg
done
```

## Used by

- [obsidian-concept-mapper](https://github.com/coppeliaMLA/obsidian-concept-mapper): renders ```` ```conceptmap ```` blocks
  in Obsidian.
