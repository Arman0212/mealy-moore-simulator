// editor.js — the left-hand machine editor.
//
// Shows: Mealy/Moore switch, example dropdown, chips for states / input symbols /
// output symbols (add and remove), the start state, and the transition table.
// Every edit goes through a pure function from core/edit.js, then the whole editor is
// re-rendered (simple and predictable) and `onChange(machine)` is called.
// Validation messages from core/machine.js are shown live under the table.

import { el, clear } from "./dom.js";
import { MEALY, MOORE, validateMachine, createBlankMachine, cloneMachine } from "../core/machine.js";
import { EXAMPLES, getExample } from "../core/examples.js";
import * as edit from "../core/edit.js";

/**
 * @param {HTMLElement} container
 * @param {{ onChange: (machine, info) => void }} options
 *        info = { valid, errors, exampleId } so the app can decide whether to convert.
 * @returns {{ setMachine(machine, exampleId?): void, getMachine(): object }}
 */
export function createEditor(container, { onChange }) {
  let machine = createBlankMachine(MEALY);
  let exampleId = "";     // which example is loaded ("" = custom / edited)
  let errorText = "";     // last error from an edit operation (e.g. duplicate name)
  let refocus = null;     // data-focus key of the input to focus after re-render

  /** Apply an edit function; on success re-render and notify the app. */
  function apply(fn) {
    try {
      machine = fn(machine);
      errorText = "";
      exampleId = ""; // the user changed something, so it is no longer the pristine example
    } catch (e) {
      errorText = e.message;
    }
    render();
    notify();
  }

  function notify() {
    const { valid, errors } = validateMachine(machine);
    onChange(cloneMachine(machine), { valid, errors, exampleId });
  }

  // --- Small builders ----------------------------------------------------------

  /** A list of removable chips plus a "+ add" input. */
  function chipList(items, { key, placeholder, onAdd, onRemove }) {
    const input = el("input", {
      type: "text", placeholder, "aria-label": placeholder, dataset: { focus: key },
      onkeydown: (e) => { if (e.key === "Enter") add(); },
    });
    function add() {
      refocus = key;
      onAdd(input.value);
    }
    return el("div", { class: "chips" },
      items.map((item) =>
        el("span", { class: "chip" }, item,
          el("button", { title: `Remove ${item}`, "aria-label": `Remove ${item}`, onclick: () => onRemove(item) }, "×"))),
      el("span", { class: "chip-add" }, input, el("button", { class: "btn small", onclick: add }, "+ Add")));
  }

  /** A <select> over `options`; shows a blank "—" choice and red outline if unset. */
  function picker(options, value, onPick, label) {
    const missing = !options.includes(value);
    return el("select", {
      class: missing ? "missing" : "", "aria-label": label, title: label,
      onchange: (e) => onPick(e.target.value),
    },
      missing ? el("option", { value: "", selected: true }, "—") : null,
      options.map((o) => el("option", { value: o, selected: o === value }, o)));
  }

  // --- Transition table ----------------------------------------------------------

  function table() {
    const m = machine;
    const isMealy = m.type === MEALY;
    const head = el("tr", {},
      el("th", {}, "State"),
      m.inputAlphabet.map((a) => el("th", {}, isMealy ? `on ${a}: δ / λ` : `on ${a}: δ`)),
      isMealy ? null : el("th", {}, "output λ"),
      el("th", {}, ""));

    const rows = m.states.map((q) => {
      const nameInput = el("input", {
        type: "text", class: "state-name", value: q, "aria-label": `Rename state ${q}`,
        title: "Type to rename this state",
        onchange: (e) => apply((mm) => edit.renameState(mm, q, e.target.value)),
      });
      const cells = m.inputAlphabet.map((a) => {
        const target = picker(m.states, m.transitions[q]?.[a],
          (v) => apply((mm) => edit.setTransition(mm, q, a, v)), `δ(${q}, ${a})`);
        if (!isMealy) return el("td", {}, target);
        const out = picker(m.outputAlphabet, m.outputs[q]?.[a],
          (v) => apply((mm) => edit.setOutput(mm, q, a, v)), `λ(${q}, ${a})`);
        return el("td", {}, el("span", { class: "cell" }, target, el("span", { class: "slash" }, "/"), out));
      });
      const mooreOut = isMealy ? null : el("td", {},
        picker(m.outputAlphabet, m.outputs[q], (v) => apply((mm) => edit.setOutput(mm, q, null, v)), `λ(${q})`));
      return el("tr", {},
        el("th", { class: "state-cell" },
          q === m.start ? el("span", { class: "start-mark", title: "Start state" }, "→") : null,
          nameInput),
        cells, mooreOut,
        el("td", {}, el("button", {
          class: "btn icon ghost", title: `Remove state ${q}`, "aria-label": `Remove state ${q}`,
          onclick: () => apply((mm) => edit.removeState(mm, q)),
        }, "🗑")));
    });

    return el("div", { class: "table-wrap" },
      el("table", { class: "tt" }, el("thead", {}, head), el("tbody", {}, rows)));
  }

  // --- Whole editor ------------------------------------------------------------------

  function render() {
    clear(container);
    const m = machine;
    const example = EXAMPLES.find((x) => x.id === exampleId);

    // Example dropdown + "new" button.
    const exampleSelect = el("select", {
      "aria-label": "Load an example machine",
      onchange: (e) => {
        if (!e.target.value) return;
        machine = getExample(e.target.value); // a fresh copy, safe to edit
        exampleId = e.target.value;
        errorText = "";
        render();
        notify();
      },
    },
      el("option", { value: "", selected: !example }, example ? "— custom —" : "— choose an example —"),
      EXAMPLES.map((x) => el("option", { value: x.id, selected: x.id === exampleId }, x.name)));

    const typeSwitch = el("div", { class: "seg", role: "group", "aria-label": "Machine type" },
      [MEALY, MOORE].map((t) => el("button", {
        class: m.type === t ? "active" : "",
        "aria-pressed": String(m.type === t),
        onclick: () => { if (m.type !== t) apply((mm) => edit.changeType(mm, t)); },
      }, t === MEALY ? "Mealy" : "Moore")));

    const { valid, errors } = validateMachine(m);
    const validation = valid
      ? el("div", { class: "validation ok" }, `✅ Valid, complete ${m.type === MEALY ? "Mealy" : "Moore"} machine (${m.states.length} states).`)
      : el("div", { class: "validation bad" },
          el("strong", {}, `⚠️ ${errors.length} problem${errors.length > 1 ? "s" : ""} — fix these to convert:`),
          el("ul", {}, errors.map((e) => el("li", {}, e))));

    container.append(
      el("div", { class: "field" },
        el("label", {}, "Load example"),
        el("div", { class: "row" }, exampleSelect,
          el("button", {
            class: "btn small", title: "Start from an empty one-state machine",
            onclick: () => apply((mm) => createBlankMachine(mm.type)),
          }, "New")),
        example ? el("p", { class: "example-desc" }, example.description) : null),

      el("div", { class: "field" },
        el("span", { class: "field-label" }, "Type"),
        el("div", { class: "row" }, typeSwitch,
          el("span", { class: "example-desc" }, m.type === MEALY ? "output on edges λ(q, a)" : "output on states λ(q)"))),

      el("div", { class: "field" },
        el("span", { class: "field-label" }, "States Q"),
        chipList(m.states, {
          key: "add-state", placeholder: edit.freshName(m.states),
          onAdd: (v) => apply((mm) => edit.addState(mm, v)),
          onRemove: (q) => apply((mm) => edit.removeState(mm, q)),
        })),

      el("div", { class: "field" },
        el("span", { class: "field-label" }, "Input alphabet Σ"),
        chipList(m.inputAlphabet, {
          key: "add-input", placeholder: "symbol",
          onAdd: (v) => apply((mm) => edit.addInputSymbol(mm, v)),
          onRemove: (a) => apply((mm) => edit.removeInputSymbol(mm, a)),
        })),

      el("div", { class: "field" },
        el("span", { class: "field-label" }, "Output alphabet Δ"),
        chipList(m.outputAlphabet, {
          key: "add-output", placeholder: "symbol",
          onAdd: (v) => apply((mm) => edit.addOutputSymbol(mm, v)),
          onRemove: (o) => apply((mm) => edit.removeOutputSymbol(mm, o)),
        })),

      el("div", { class: "field" },
        el("label", {}, "Start state"),
        picker(m.states, m.start, (v) => apply((mm) => edit.setStart(mm, v)), "Start state")),

      el("div", { class: "field" },
        el("span", { class: "field-label" }, "Transition table"),
        table()),

      el("p", { class: "editor-error", role: "alert" }, errorText),
      validation,
    );

    // Keep typing flow: after adding a chip, focus goes back to the same add box.
    if (refocus) {
      container.querySelector(`[data-focus="${refocus}"]`)?.focus();
      refocus = null;
    }
  }

  render();

  return {
    /** Replace the machine (e.g. after importing JSON) and notify listeners. */
    setMachine(m, id = "") {
      machine = cloneMachine(m);
      exampleId = id;
      errorText = "";
      render();
      notify();
    },
    getMachine: () => cloneMachine(machine),
  };
}
