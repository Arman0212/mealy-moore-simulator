// main.js — application entry point. Wires the panels together.
//
// The app keeps one central `app` object:
//   app.original  — the machine being edited (always a copy)
//   app.valid     — whether it passes validation
//   app.result    — conversion result { machine, steps, origin } (null if invalid)
//   app.minimize  — is the "Minimize" toggle on?
//   app.min       — minimize(app.result.machine) result { machine, steps, origin } or null
//   app.stepMode  — which steps the Steps tab replays: "convert" or "minimize"
// shownMachine() is the converted machine actually on screen (minimised or not); the graph,
// the string tester and the Verify panel all use it.
// Panels read from it; the editor writes to it through onMachineChange().

import { createEditor } from "./ui/editor.js";
import { initTheme } from "./ui/theme.js";
import { el, clear } from "./ui/dom.js";
import { createGraph, outputColour } from "./ui/graph.js";
import { createStepper } from "./ui/stepper.js";
import { createTester } from "./ui/tester.js";
import { createVerify } from "./ui/verify.js";
import { createLearn } from "./ui/learn.js";
import { convert } from "./core/convert.js";
import { minimize, stateMapFromOrigin, mapHighlight } from "./core/minimize.js";
import { MEALY, machineToJSON, parseMachineJSON } from "./core/machine.js";
import { downloadText, downloadDataUrl, pickTextFile, slug, toast } from "./ui/io.js";
import { getExample } from "./core/examples.js";

const $ = (sel) => document.querySelector(sel);

const app = {
  original: null,
  valid: false,
  errors: [],
  exampleId: "",
  result: null,
  minimize: false,
  min: null,
  stepMode: "convert",
};

/** The converted machine as displayed: the minimised one when the toggle is on. */
const shownMachine = () => (app.minimize && app.min ? app.min.machine : app.result?.machine ?? null);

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

function onMachineChange(machine, { valid, errors, exampleId }) {
  app.original = machine;
  app.exampleId = exampleId ?? "";
  app.valid = valid;
  app.errors = errors;
  app.result = null;
  app.min = null;
  if (valid) {
    try {
      app.result = convert(machine);
      app.min = minimize(app.result.machine);
    } catch (e) {
      app.errors = [e.message];
      app.valid = false;
      app.result = null;
    }
  }
  renderAll();
}

// ---------- Minimize toggle (for the converted machine) ----------
// Conversion can produce redundant states (e.g. two Moore copies that behave the same).
// When ticked, the right-hand graph, the tester and the Verify panel use the minimised
// machine, and the Steps tab can replay the minimisation as well.
const minimizeBox = el("input", { type: "checkbox", id: "minimize-toggle" });
minimizeBox.addEventListener("change", () => {
  app.minimize = minimizeBox.checked;
  app.stepMode = app.minimize ? "minimize" : "convert"; // show what just changed
  renderAll();
});

// ---------- Graphs (original on the left, converted on the right) ----------
const graphs = {
  original: createGraph($("#graph-original")),
  converted: createGraph($("#graph-converted")),
};
// "Re-layout" puts dragged nodes back where the automatic layout wants them.
for (const [key, graph] of Object.entries(graphs)) {
  if (key === "converted") {
    $("#converted-actions").append(el("label", {
      class: "toggle", title: "Remove unreachable states and merge equivalent states (partition refinement)",
    }, minimizeBox, " Minimize"));
  }
  $(`#${key}-actions`).append(
    el("button", { class: "btn small", title: "Re-run the automatic layout", onclick: () => graph.relayout() }, "↺ Layout"),
    el("button", { class: "btn small", title: "Save this graph as a PNG image", onclick: () => exportPng(key) }, "⬇ PNG"),
    el("button", { class: "btn small", title: "Save this machine as a JSON file", onclick: () => exportJson(key) }, "⬇ JSON"),
  );
  if (key === "original") {
    $("#original-actions").append(
      el("button", { class: "btn small", title: "Load a machine from a JSON file", onclick: importJson }, "⬆ Import"));
  }
}

// ---------- Export / import ----------
/** Base file name, e.g. "split-demo-mealy-converted-moore-min". */
function fileBase(key) {
  const m = key === "original" ? app.original : shownMachine();
  let name = `${slug(app.exampleId || "machine")}-${key}-${m.type}`;
  if (key === "converted" && app.minimize) name += "-min";
  return name;
}

function exportJson(key) {
  const m = key === "original" ? app.original : shownMachine();
  if (!m) return toast("Nothing to export yet — the machine is not valid.", "error");
  downloadText(`${fileBase(key)}.json`, machineToJSON(m));
}

function exportPng(key) {
  const png = graphs[key].toPng();
  if (!png) return toast("Nothing to export — the graph is empty.", "error");
  downloadDataUrl(`${fileBase(key)}.png`, png);
}

async function importJson() {
  const text = await pickTextFile();
  if (text === null) return; // cancelled
  const r = parseMachineJSON(text);
  if (!r.ok) return toast(`Import failed: ${r.error}`, "error");
  editor.setMachine(r.machine);
  toast(app.valid
    ? `Imported a ${typeName(r.machine.type)} machine with ${r.machine.states.length} state(s).`
    : "Imported, but the machine is incomplete — see the messages in the editor.", app.valid ? "info" : "error");
}

function renderAll() {
  $("#original-type").textContent = app.original ? typeName(app.original.type) : "";
  const conv = shownMachine();
  let badge = app.result ? typeName(app.result.machine.type) : "";
  if (conv && app.minimize) {
    const before = app.result.machine.states.length;
    badge += before === conv.states.length ? " · already minimal" : ` · minimised ${before}→${conv.states.length}`;
  }
  $("#converted-type").textContent = badge;
  // The original is drawn even while invalid (missing transitions are simply not drawn),
  // so students can watch the diagram grow as they fill in the table.
  graphs.original.setMachine(app.original?.states.length ? app.original : null,
    "Add a state in the editor to see the graph.");
  graphs.converted.setMachine(conv,
    "The converted machine appears here once the original is valid.");
  renderSteps();
  tester.setMachines(app.valid ? app.original : null, conv);
  verify.setMachines(app.valid ? app.original : null, conv);
}

// The Steps tab and the Test-string tab both draw on the graphs, so only the visible one may.
function onSideTabChange(side) {
  stepper.stop();
  tester.stop();
  graphs.original.clearHighlight();
  graphs.converted.clearHighlight();
  if (side === "steps") {
    const i = stepper.index;
    showStep(i >= 0 && app.result ? currentSteps()[i] : null);
  } else if (side === "tester") {
    tester.refresh();
  }
}

// ---------- Step-by-step replay of the conversion (and minimisation) ----------
// The stepper only replays steps computed by the core modules; each step says which
// states/edges to light up in the original graph and in the converted graph.
const stepsBox = $("#side-steps");
const stepsEmpty = el("p", { class: "placeholder" }, "No conversion yet — the machine is not valid.");
// "Conversion | Minimisation" switch, only visible while the Minimize toggle is on.
const modeButtons = {
  convert: el("button", { class: "tab", onclick: () => setStepMode("convert") }, "Conversion steps"),
  minimize: el("button", { class: "tab", onclick: () => setStepMode("minimize") }, "Minimisation steps"),
};
const modeBar = el("nav", { class: "step-mode" }, modeButtons.convert, modeButtons.minimize);
const stepper = createStepper(stepsBox, { onStep: showStep });
stepsBox.prepend(stepsEmpty, modeBar);

function setStepMode(mode) {
  app.stepMode = mode;
  graphs.original.clearHighlight();
  graphs.converted.clearHighlight();
  renderSteps();
}

/** The step list the stepper is currently replaying. */
function currentSteps() {
  if (!app.result) return [];
  return app.minimize && app.stepMode === "minimize" ? app.min.steps : app.result.steps;
}

function showStep(step) {
  graphs.original.clearHighlight();
  graphs.converted.clearHighlight();
  if (!step) return;
  // colourStatesByOutput: in a Moore graph, colour each highlighted state's border by its
  // output, matching the colours of the Mealy edges that carry that output.
  if (!app.minimize) {
    graphs.original.highlight({ ...step.highlight.original, colourStatesByOutput: true });
    graphs.converted.highlight({ ...step.highlight.result, colourStatesByOutput: true });
    return;
  }
  // The right-hand graph shows the MINIMISED machine, whose state names differ from the
  // ones the steps talk about, so translate the highlight through minimize().origin.
  const toMin = stateMapFromOrigin(app.min.origin);
  if (app.stepMode === "convert") {
    graphs.original.highlight({ ...step.highlight.original, colourStatesByOutput: true });
    graphs.converted.highlight({ ...mapHighlight(step.highlight.result, toMin), colourStatesByOutput: true });
  } else {
    // Minimisation steps: their "original" side is the unminimised converted machine
    // (not drawn), so show both sides on the minimised graph.
    const a = mapHighlight(step.highlight.original, toMin);
    const b = step.highlight.result;
    graphs.converted.highlight({
      states: [...new Set([...a.states, ...b.states])],
      edges: [...a.edges, ...b.edges],
    });
  }
}

function renderSteps() {
  const ok = Boolean(app.result);
  stepsEmpty.hidden = ok;
  for (const child of stepsBox.children) if (child !== stepsEmpty) child.hidden = !ok;
  modeBar.hidden = !ok || !app.minimize;
  if (!ok) return stepper.setSteps([]);
  const mode = app.minimize ? app.stepMode : "convert";
  for (const [k, b] of Object.entries(modeButtons)) b.classList.toggle("active", k === mode);
  if (mode === "minimize") {
    stepper.setSteps(app.min.steps, null,
      `Minimisation of the converted ${typeName(app.result.machine.type)} machine: ` +
      `${app.min.steps.length} steps (remove unreachable states, then partition refinement). ` +
      "Highlights appear on the minimised graph on the right.");
    return;
  }
  const machine = app.original;
  const direction = machine.type === MEALY ? "Mealy → Moore" : "Moore → Mealy";
  stepper.setSteps(app.result.steps, (o) => outputColour(machine, o),
    `${direction}: ${app.result.steps.length} steps. Press Next (or →) to walk through the ` +
    "conversion; affected states and edges light up in both graphs. Click any step to jump to it." +
    (app.minimize ? " (The converted graph is minimised, so merged states light up together.)" : ""));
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
// ---------- Learn tab ----------
// Theory panel; its worked example can be opened in the simulator.
createLearn($("#view-learn"), {
  onOpenExample(id) {
    editor.setMachine(getExample(id), id);
    document.querySelector('.main-tabs .tab[data-view="simulator"]').click();
  },
});

// ---------- Start ----------
const editor = createEditor($("#editor"), { onChange: onMachineChange });
// Open with the state-splitting demo so the conversion is interesting straight away.
editor.setMachine(getExample("split-demo-mealy"), "split-demo-mealy");
// A sample word so the tester shows something straight away.
tester.setInput("0110");
