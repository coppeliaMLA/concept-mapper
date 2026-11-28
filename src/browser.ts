/**
 * Browser entry, bundled to `dist/concept-mapper.min.js` as the global
 * `conceptMapper`. Works like mermaid:
 *
 *   <pre class="conceptmap">
 *   Tensorflow =implements= deep neural nets
 *   </pre>
 *   <script src="concept-mapper.min.js"></script>
 *   <script>conceptMapper.initialize({ theme: "default" });</script>
 */
import { render, type RenderOptions } from "./render.js";

export * from "./index.js";

export interface RunOptions extends RenderOptions {
  /** CSS selector for diagram containers. Default `.conceptmap`. */
  querySelector?: string;
  /** Specific elements instead of a selector. */
  nodes?: ArrayLike<HTMLElement>;
}

let config: RenderOptions = {};
let counter = 0;

/** Render every matching element that has not been rendered yet. */
export function run(options: RunOptions = {}): void {
  const { querySelector = ".conceptmap", nodes, ...renderOptions } = options;
  const elements = nodes ?? document.querySelectorAll<HTMLElement>(querySelector);
  Array.from(elements).forEach((el) => {
    if (el.getAttribute("data-processed")) return;
    const source = el.textContent ?? "";
    try {
      el.innerHTML = render(source, { ...config, ...renderOptions, id: `concept-map-${++counter}` });
    } catch (e) {
      el.textContent = (e as Error).message;
      el.classList.add("conceptmap-error");
    }
    el.setAttribute("data-processed", "true");
  });
}

/** Set default options; with `startOnLoad` (default true), render on page load. */
export function initialize(options: RenderOptions & { startOnLoad?: boolean } = {}): void {
  const { startOnLoad = true, ...rest } = options;
  config = rest;
  if (!startOnLoad) return;
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => run());
  else run();
}
