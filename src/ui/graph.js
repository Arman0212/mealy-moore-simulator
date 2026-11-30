// graph.js — draws one machine as a state diagram with Cytoscape.js + the dagre layout.
//
//   const g = createGraph(containerElement);
//   g.setMachine(machine)            // draw (or redraw) a machine; null + message → empty view
//   g.highlight({ states, edges })   // light up states and edges (from a conversion step)
//   g.setActive({ state, edge })     // "current position" marker used by the string tester
//   g.clearHighlight()
//   g.toPng()                        // data-URL of the whole graph (for "export PNG")
//
// Drawing conventions (as in most textbooks):
//   - Mealy: nodes show the state name, edges show "input/output" (e.g. 0/a).
//   - Moore: nodes show "state / output" (e.g. q1 / b), edges show only the input.
//   - Several transitions between the same pair of states are drawn as ONE edge with a
//     combined label ("0/a, 1/b") so the picture stays readable.
//   - The start state gets an incoming arrow from an invisible node on its left.
//
// The cytoscape library is loaded by index.html as a classic <script>, so it is the global
// `window.cytoscape`; cytoscape-dagre registers the "dagre" layout on it automatically.

import { MEALY } from "../core/machine.js";
import { currentTheme, onThemeChange } from "./theme.js";

const START_NODE = "__start__";

// Colours used to tell outputs apart (e.g. when a Mealy state is entered with outputs a and b,
// the incoming edges are drawn in two different colours). Chosen to work on light and dark.
export const OUTPUT_COLOURS = ["#e8590c", "#2f9e44", "#9c36b5", "#1c7ed6", "#c2255c", "#0c8599", "#a08000", "#5c7cfa"];

/** Colour for output symbol `o` of a machine (stable: based on its index in the alphabet). */
export function outputColour(machine, o) {
  const i = machine.outputAlphabet.indexOf(o);
  return OUTPUT_COLOURS[(i < 0 ? 0 : i) % OUTPUT_COLOURS.length];
}

/** Read a CSS custom property from :root (so the graph follows the light/dark theme). */
function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

// Node / edge ids. Prefixes keep state names from clashing with our helper ids.
const nodeId = (q) => `n:${q}`;
const edgeId = (from, to) => `e:${from}→${to}`;

/** Build the Cytoscape stylesheet from the current theme colours. */
function buildStyle() {
  const text = cssVar("--text");
  const panel = cssVar("--panel");
  const panel2 = cssVar("--panel-2");
  const muted = cssVar("--muted");
  const accent = cssVar("--accent");
  const border = currentTheme() === "dark" ? "#8090b0" : "#4a5570";
  return [
    {
      selector: "node",
      style: {
        shape: "ellipse",
        width: "data(w)",
        height: 46,
        "background-color": panel2,
        "border-width": 2,
        "border-color": border,
        label: "data(label)",
        color: text,
        "font-family": "ui-monospace, SF Mono, Menlo, Consolas, monospace",
        "font-size": 15,
        "font-weight": 600,
        "text-valign": "center",
        "text-halign": "center",
        "transition-property": "border-width",
        "transition-duration": "180ms",
      },
    },
    { selector: "node.start", style: { "border-width": 3 } },
    {
      selector: `node#${CSS.escape(START_NODE)}`,
      style: { width: 1, height: 1, opacity: 0, label: "", events: "no" },
    },
    {
      selector: "edge",
      style: {
        width: 2,
        "curve-style": "bezier",
        "control-point-step-size": 50,
        "line-color": muted,
        "target-arrow-color": muted,
        "target-arrow-shape": "triangle",
        "arrow-scale": 1.2,
        label: "data(label)",
        color: text,
        "font-family": "ui-monospace, SF Mono, Menlo, Consolas, monospace",
        "font-size": 14,
        "text-background-color": panel,
        "text-background-opacity": 0.9,
        "text-background-padding": 2,
        "text-background-shape": "roundrectangle",
        "loop-direction": "-45deg",
        "loop-sweep": "-60deg",
        "transition-property": "width",
        "transition-duration": "180ms",
      },
    },
    { selector: "edge.start-arrow", style: { label: "", "line-color": text, "target-arrow-color": text, width: 2.5 } },
    // Highlight from a conversion step.
    { selector: "node.hl", style: { "border-color": accent, "border-width": 4, "background-color": cssVar("--accent-soft") } },
    { selector: "edge.hl", style: { width: 4, "line-color": accent, "target-arrow-color": accent } },
    // Highlight coloured by output symbol: the colour is stored in the element's data
    // (hlColour) so one rule serves every output. Listed after .hl so it wins.
    { selector: "edge.hl-out", style: { "line-color": "data(hlColour)", "target-arrow-color": "data(hlColour)" } },
    { selector: "node.hl-out", style: { "border-color": "data(hlColour)" } },
    // Everything not highlighted is faded so the eye goes to the step.
    { selector: ".dim", style: { opacity: 0.3 } },
    // Current position while simulating a string.
    { selector: "node.active", style: { "background-color": cssVar("--ok"), color: panel, "border-color": cssVar("--ok"), "border-width": 4 } },
    { selector: "edge.active", style: { width: 5, "line-color": cssVar("--ok"), "target-arrow-color": cssVar("--ok") } },
  ];
}

/** Turn a machine into Cytoscape elements (nodes + grouped edges + start arrow). */
function toElements(m) {
  const isMealy = m.type === MEALY;
  const elements = [];

  for (const q of m.states) {
    const label = isMealy ? q : `${q} / ${m.outputs?.[q] ?? "?"}`;
    elements.push({
      group: "nodes",
      data: { id: nodeId(q), state: q, label, w: Math.max(54, label.length * 10 + 26) },
      classes: q === m.start ? "start" : "",
    });
  }

  // Group transitions by (from, to) so parallel edges share one arrow and one label.
  const groups = new Map();
  for (const q of m.states) {
    for (const a of m.inputAlphabet) {
      const to = m.transitions[q]?.[a];
      if (to === undefined || !m.states.includes(to)) continue; // incomplete machine: skip
      const id = edgeId(q, to);
      if (!groups.has(id)) groups.set(id, { from: q, to, parts: [], symbols: [] });
      const g = groups.get(id);
      g.symbols.push(a);
      g.parts.push(isMealy ? `${a}/${m.outputs?.[q]?.[a] ?? "?"}` : a);
    }
  }
  for (const [id, g] of groups) {
    elements.push({
      group: "edges",
      data: { id, source: nodeId(g.from), target: nodeId(g.to), label: g.parts.join(", "), symbols: g.symbols },
    });
  }

  if (m.states.includes(m.start)) {
    elements.push({ group: "nodes", data: { id: START_NODE, label: "", w: 1 } });
    elements.push({
      group: "edges",
      data: { id: "e:start", source: START_NODE, target: nodeId(m.start), label: "" },
      classes: "start-arrow",
    });
  }
  return elements;
}

export function createGraph(container) {
  let cy = null;
  let machine = null;
  let emptyBox = null;

  function showEmpty(message) {
    if (cy) { cy.destroy(); cy = null; }
    if (!emptyBox) {
      emptyBox = document.createElement("div");
      emptyBox.className = "graph-empty";
    }
    emptyBox.textContent = message;
    container.append(emptyBox);
  }

  function runLayout() {
    if (!cy) return;
    // Left-to-right is the textbook look, but our side-by-side panes are often tall and
    // narrow; then a top-to-bottom layout uses the space far better (bigger, readable nodes).
    const { width, height } = container.getBoundingClientRect();
    cy.layout({
      name: "dagre",
      rankDir: width >= height * 0.8 ? "LR" : "TB",
      nodeSep: 50,
      rankSep: 90,
      edgeSep: 20,
      padding: 30,
      fit: true,
      animate: false,
    }).run();
    fitView();
  }

  /** Fit the whole graph in view, but don't blow tiny graphs (1–2 states) up to giant size. */
  function fitView() {
    if (!cy) return;
    cy.fit(undefined, 30);
    if (cy.zoom() > 1.5) { cy.zoom(1.5); cy.center(); }
  }

  /** The Cytoscape edge drawing transition (from, symbol), or an empty collection. */
  function edgeFor(from, symbol) {
    const to = machine?.transitions[from]?.[symbol];
    if (to === undefined) return cy.collection();
    return cy.getElementById(edgeId(from, to));
  }

  function clearHighlight() {
    if (!cy) return;
    cy.elements().removeClass("hl hl-out dim active");
  }

  // Keep the graph sized to its pane (the pane changes size with the window / layout).
  const resizeObserver = new ResizeObserver(() => {
    if (cy) { cy.resize(); fitView(); }
  });
  resizeObserver.observe(container);

  onThemeChange(() => { if (cy) cy.style(buildStyle()); });

  return {
    /** Draw a machine. Pass null with a message to show an empty pane instead. */
    setMachine(m, message = "Nothing to show yet.") {
      machine = m;
      if (!m) return showEmpty(message);
      emptyBox?.remove();
      if (cy) cy.destroy();
      cy = window.cytoscape({
        container,
        elements: toElements(m),
        style: buildStyle(),
        minZoom: 0.2,
        maxZoom: 3,
        boxSelectionEnabled: false,
        autoungrabify: false, // nodes are draggable
      });
      runLayout();
    },

    /**
     * Highlight part of the graph and fade the rest.
     *   states : state names to highlight
     *   edges  : [{ from, symbol, output? }]; if `output` is given the edge is coloured by it
     *            (so you can see e.g. which incoming edges carry a and which carry b)
     *   colourStatesByOutput : for Moore graphs, colour each highlighted node's border by its output
     */
    highlight({ states = [], edges = [], colourStatesByOutput = false } = {}) {
      if (!cy) return;
      clearHighlight();
      if (states.length === 0 && edges.length === 0) return;
      cy.elements().not(`#${CSS.escape(START_NODE)}, .start-arrow`).addClass("dim");
      for (const q of states) {
        const n = cy.getElementById(nodeId(q));
        n.removeClass("dim").addClass("hl");
        if (colourStatesByOutput && machine.type !== MEALY) {
          n.data("hlColour", outputColour(machine, machine.outputs[q])).addClass("hl-out");
        }
      }
      for (const e of edges) {
        const edge = edgeFor(e.from, e.symbol);
        if (edge.empty()) continue;
        edge.removeClass("dim").addClass("hl");
        edge.source().removeClass("dim");
        edge.target().removeClass("dim");
        if (e.output !== undefined) {
          const c = outputColour(machine, e.output);
          // NB: parallel transitions share one drawn edge, so if two of them carry different
          // outputs the last one listed decides the colour.
          edge.data("hlColour", c).addClass("hl-out");
        }
      }
    },

    /** Mark the current state (and the edge just taken) while simulating a string. */
    setActive({ state = null, edge = null } = {}) {
      if (!cy) return;
      cy.elements().removeClass("active");
      if (state !== null) cy.getElementById(nodeId(state)).addClass("active");
      if (edge) edgeFor(edge.from, edge.symbol).addClass("active");
    },

    clearHighlight,

    /** Re-run the automatic layout (after the user has dragged nodes around). */
    relayout: runLayout,

    /** PNG of the full graph as a data URL, on the panel background colour. */
    toPng() {
      if (!cy) return null;
      return cy.png({ full: true, scale: 2, bg: cssVar("--panel") });
    },

    get machine() { return machine; },
  };
}
