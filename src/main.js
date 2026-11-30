// main.js — application entry point. Wires the panels together.
//
// The app keeps one central `app` object:
//   app.original  — the machine being edited (always a copy)
//   app.valid     — whether it passes validation
//   app.result    — conversion result { machine, steps, origin } (null if invalid)
// Panels read from it; the editor writes to it through onMachineChange().

import { createEditor } from "./ui/editor.js";
import { initTheme } from "./ui/theme.js";
import { el, clear } from "./ui/dom.js";
import { createGraph, outputColour } from "./ui/graph.js";
import { createStepper } from "./ui/stepper.js";
import { createTester } from "./ui/tester.js";
import { createVerify } from "./ui/verify.js";
import { convert } from "./core/convert.js";
import { MEALY } from "./core/machine.js";
import { getExample } from "./core/examples.js";

const $ = (sel) => document.querySelector(sel);

const app = {
  original: null,
  valid: false,
  errors: [],
  result: null,
};

// ---------- Main tabs (Simulator / Learn) ----------
for (const tab of document.querySelectorAll(".main-tabs .tab")) {
  tab.addEventListener("click", () => {
    for (const t of document.querySelectorAll(".main-tabs .tab")) {
      t.classList.toggle("active", t === tab);
      t.setAttribute("aria-selected", String(t === tab));
    }
    $("#view-simulator").hidden = tab.dataset.view !== "simulator";
    $("#view-learn").hidden = tab.dataset.view !== "learn";
  });
}

// ---------- Side tabs (Steps / Test string / Verify) ----------
for (const tab of document.querySelectorAll(".side-tabs .tab")) {
  tab.addEventListener("click", () => {
    for (const t of document.querySelectorAll(".side-tabs .tab")) t.classList.toggle("active", t === tab);
    for (const view of document.querySelectorAll(".side-view")) view.hidden = view.id !== `side-${tab.dataset.side}`;
    onSideTabChange(tab.dataset.side);
  });
}

initTheme($("#theme-toggle"));

// ---------- React to edits ----------
const typeName = (t) => (t === MEALY ? "Mealy" : "Moore");

function onMachineChange(machine, { valid, errors }) {
  app.original = machine;
  app.valid = valid;
  app.errors = errors;
  app.result = null;
  if (valid) {
    try {
      app.result = convert(machine);
    } catch (e) {
      app.errors = [e.message];
      app.valid = false;
    }
  }
  renderAll();
}

// ---------- Graphs (original on the left, converted on the right) ----------
const graphs = {
  original: createGraph($("#graph-original")),
  converted: createGraph($("#graph-converted")),
};
// "Re-layout" puts dragged nodes back where the automatic layout wants them.
for (const [key, graph] of Object.entries(graphs)) {
  $(`#${key}-actions`).append(
    el("button", { class: "btn small", title: "Re-run the automatic layout", onclick: () => graph.relayout() }, "↺ Layout"),
  );
}

function renderAll() {
  $("#original-type").textContent = app.original ? typeName(app.original.type) : "";
  $("#converted-type").textContent = app.result ? typeName(app.result.machine.type) : "";
  // The original is drawn even while invalid (missing transitions are simply not drawn),
  // so students can watch the diagram grow as they fill in the table.
  graphs.original.setMachine(app.original?.states.length ? app.original : null,
    "Add a state in the editor to see the graph.");
  graphs.converted.setMachine(app.result?.machine ?? null,
    "The converted machine appears here once the original is valid.");
  renderSteps();
  tester.setMachines(app.valid ? app.original : null, app.result?.machine ?? null);
  verify.setMachines(app.valid ? app.original : null, app.result?.machine ?? null);
}

// The Steps tab and the Test-string tab both draw on the graphs, so only the visible one may.
function onSideTabChange(side) {
  stepper.stop();
  tester.stop();
  graphs.original.clearHighlight();
  graphs.converted.clearHighlight();
  if (side === "steps") {
    const i = stepper.index;
    showStep(i >= 0 && app.result ? app.result.steps[i] : null);
  } else if (side === "tester") {
    tester.refresh();
  }
}

// ---------- Step-by-step replay of the conversion ----------
// The stepper only replays app.result.steps; each step says which states/edges to light up
// in the original graph and in the converted graph.
const stepsBox = $("#side-steps");
const stepsEmpty = el("p", { class: "placeholder" }, "No conversion yet — the machine is not valid.");
const stepper = createStepper(stepsBox, { onStep: showStep });
stepsBox.prepend(stepsEmpty);

function showStep(step) {
  if (!step) {
    graphs.original.clearHighlight();
    graphs.converted.clearHighlight();
    return;
  }
  // colourStatesByOutput: in a Moore graph, colour each highlighted state's border by its
  // output, matching the colours of the Mealy edges that carry that output.
  graphs.original.highlight({ ...step.highlight.original, colourStatesByOutput: true });
  graphs.converted.highlight({ ...step.highlight.result, colourStatesByOutput: true });
}

function renderSteps() {
  const ok = Boolean(app.result);
  stepsEmpty.hidden = ok;
  for (const child of stepsBox.children) if (child !== stepsEmpty) child.hidden = !ok;
  if (!ok) return stepper.setSteps([]);
  const machine = app.original;
  const direction = machine.type === MEALY ? "Mealy → Moore" : "Moore → Mealy";
  stepper.setSteps(app.result.steps, (o) => outputColour(machine, o),
    `${direction}: ${app.result.steps.length} steps. Press Next (or →) to walk through the ` +
    "conversion; affected states and edges light up in both graphs. Click any step to jump to it.");
}

// ---------- String tester ----------
// The tester runs both machines on a word; at each animation position it tells us which
// state each machine is in and which edge it just took, and we mark those in the graphs.
const tester = createTester($("#side-tester"), {
  onPosition(pos) {
    graphs.original.clearHighlight();
    graphs.converted.clearHighlight();
    if (!pos) return;
    graphs.original.setActive(pos.original);
    graphs.converted.setActive(pos.converted);
  },
});

// ---------- Equivalence panel ----------
// "Verify all strings up to length N"; a counterexample can be opened in the string tester.
const verify = createVerify($("#side-verify"), {
  onTryCounterexample(word) {
    document.querySelector('.side-tabs .tab[data-side="tester"]').click();
    tester.setInput(word);
  },
});
$("#view-learn").append(el("p", { class: "placeholder" }, "Theory panel — coming soon."));

// ---------- Start ----------
const editor = createEditor($("#editor"), { onChange: onMachineChange });
// Open with the state-splitting demo so the conversion is interesting straight away.
editor.setMachine(getExample("split-demo-mealy"), "split-demo-mealy");
// A sample word so the tester shows something straight away.
tester.setInput("0110");
