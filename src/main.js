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

function renderAll() {
  $("#original-type").textContent = app.original ? typeName(app.original.type) : "";
  $("#converted-type").textContent = app.result ? typeName(app.result.machine.type) : "";
  // Graph panes — the Cytoscape view is wired in a later step; show a summary for now.
  showGraphPlaceholder($("#graph-original"), app.original,
    app.valid ? null : "Fix the validation problems in the editor to see the graph.");
  showGraphPlaceholder($("#graph-converted"), app.result?.machine,
    app.valid ? null : "The converted machine appears here once the original is valid.");
  renderSteps();
}

function showGraphPlaceholder(container, machine, message) {
  clear(container);
  const text = message ?? `${typeName(machine.type)} machine · ${machine.states.length} states`;
  container.append(el("div", { class: "graph-empty" }, text));
}

function renderSteps() {
  const box = $("#side-steps");
  clear(box);
  if (!app.result) {
    box.append(el("p", { class: "placeholder" }, "No conversion yet — the machine is not valid."));
    return;
  }
  box.append(el("ol", {}, app.result.steps.map((s) => el("li", {}, s.reason))));
}

$("#side-tester").append(el("p", { class: "placeholder" }, "String tester — coming soon."));
$("#side-verify").append(el("p", { class: "placeholder" }, "Equivalence check — coming soon."));
$("#view-learn").append(el("p", { class: "placeholder" }, "Theory panel — coming soon."));

// ---------- Start ----------
const editor = createEditor($("#editor"), { onChange: onMachineChange });
// Open with the state-splitting demo so the conversion is interesting straight away.
editor.setMachine(getExample("split-demo-mealy"), "split-demo-mealy");
