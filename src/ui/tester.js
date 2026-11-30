// tester.js — the "Test string" panel.
//
//   const tester = createTester(container, { onPosition });
//   tester.setMachines(original, converted)   // call whenever either machine changes
//   tester.stop()                             // pause the animation (e.g. when the tab is left)
//
// The student types an input word; both machines run on it (runSideBySide in core does the
// work) and their output tapes are shown in one aligned table:
//
//              start   1     0     1
//   input        ·     1     0     1
//   Mealy out    ·     a     b     a        (n symbols, one per transition)
//   Moore out    a*    a     b     a        (n+1 symbols; * = initial output, shaded)
//
// Column t (t = 0..n) means "after reading t symbols". The animation walks t from 0 to n and
// calls onPosition({ original: {state, edge}, converted: {state, edge} }) so main.js can mark
// the current state and the edge just taken in both graphs. onPosition(null) clears it.

import { el, clear } from "./dom.js";
import { runSideBySide } from "../core/equivalence.js";
import { MEALY, formatWord } from "../core/machine.js";

const ANIM_DELAY_MS = 900; // time per symbol while animating

export function createTester(container, { onPosition = () => {} } = {}) {
  let machines = { original: null, converted: null };
  let result = null; // last runSideBySide result (ok or not)
  let pos = -1; // column being shown (-1 = no animation position, whole tape visible)
  let timer = null;

  // --- Controls -----------------------------------------------------------------
  const input = el("input", {
    type: "text", class: "mono", placeholder: "e.g. 10110",
    "aria-label": "Input word",
    onkeydown: (ev) => { if (ev.key === "Enter") { ev.preventDefault(); animate(); } },
    oninput: () => { stop(); run(); },
  });
  const btnRun = el("button", { class: "btn", title: "Show the whole result at once", onclick: () => { stop(); run(); } }, "Run");
  const btnAnim = el("button", { class: "btn primary", title: "Animate symbol by symbol (Enter)", onclick: () => toggleAnimate() }, "▶ Animate");
  const btnPrev = el("button", { class: "btn", title: "One symbol back", onclick: () => { stop(); show(Math.max(0, pos - 1)); } }, "◀");
  const btnNext = el("button", { class: "btn", title: "One symbol forward", onclick: () => { stop(); stepForward(); } }, "▶");
  const hint = el("p", { class: "hint" },
    "Type a word over the input alphabet. Multi-character symbols: separate them with spaces.");
  const alphabetLine = el("p", { class: "hint" });
  const output = el("div", { class: "tester-output" });

  container.append(
    el("div", { class: "field" },
      el("label", {}, "Input word"),
      el("div", { class: "row" }, input, btnRun)),
    el("div", { class: "stepper-controls" }, btnAnim, btnPrev, btnNext),
    alphabetLine,
    hint,
    output,
  );

  // --- Running --------------------------------------------------------------------
  function run() {
    pos = -1;
    const { original, converted } = machines;
    result = original && converted ? runSideBySide(original, converted, input.value) : null;
    onPosition(null);
    render();
  }

  /** Show column t (0..n): reveal the tapes up to t and mark the position in both graphs. */
  function show(t) {
    if (!result?.ok) return;
    pos = t;
    const at = (r) => ({ state: r.path[t], edge: t > 0 ? r.steps[t - 1] : null });
    onPosition({ original: at(result.runA), converted: at(result.runB) });
    render();
  }

  function stepForward() {
    if (!result?.ok) return;
    if (pos >= result.input.length) return stop();
    show(pos + 1);
  }

  function animate() {
    stop();
    run();
    if (!result?.ok) return;
    show(0);
    timer = setInterval(() => {
      if (pos >= result.input.length) stop();
      else stepForward();
    }, ANIM_DELAY_MS);
    renderButtons();
  }
  function stop() {
    if (timer) clearInterval(timer);
    timer = null;
    renderButtons();
  }
  function toggleAnimate() { timer ? stop() : animate(); }

  // --- Rendering ------------------------------------------------------------------
  function renderButtons() {
    const ready = Boolean(result?.ok);
    btnAnim.textContent = timer ? "⏸ Pause" : "▶ Animate";
    btnAnim.disabled = !machines.converted;
    btnRun.disabled = !machines.converted;
    btnPrev.disabled = !ready || pos <= 0;
    btnNext.disabled = !ready || pos >= result.input.length;
  }

  const typeName = (m) => (m.type === MEALY ? "Mealy" : "Moore");

  /**
   * One row of the tape table. `cells` has n+1 entries (column 0 = before any input);
   * null = nothing printed in that column. Cells beyond `pos` are hidden while animating.
   */
  function tapeRow(label, cells, { initialCol = false, mismatchCol = -1, cls = "" } = {}) {
    return el("tr", { class: cls },
      el("th", { scope: "row" }, label),
      cells.map((c, t) => {
        const hidden = pos !== -1 && t > pos;
        const classes = [
          t === pos ? "current" : "",
          initialCol && t === 0 ? "initial" : "",
          t === mismatchCol ? "mismatch" : "",
          c === null ? "empty" : "",
        ].filter(Boolean).join(" ");
        return el("td", {
          class: classes,
          title: initialCol && t === 0 ? "Moore initial output λ(q0) — printed before any input is read, so it is not compared" : null,
        }, hidden ? "" : (c ?? "·"));
      }));
  }

  function render() {
    renderButtons();
    clear(output);
    const { original, converted } = machines;
    if (!original || !converted) {
      alphabetLine.textContent = "";
      output.append(el("p", { class: "placeholder" }, "Make the machine valid to test strings."));
      return;
    }
    alphabetLine.textContent = `Input alphabet: {${original.inputAlphabet.join(", ")}}`;
    if (!result) return;
    if (!result.ok) {
      output.append(el("div", { class: "validation bad" }, result.error));
      return;
    }

    const n = result.input.length;
    const A = { m: original, run: result.runA, obs: result.observableA };
    const B = { m: converted, run: result.runB, obs: result.observableB };
    // Observable output index i is printed in column i+1 (after reading symbol i+1).
    const mismatchCol = result.mismatchAt === -1 ? -1 : result.mismatchAt + 1;
    const outputCells = (x) => (x.m.type === MEALY ? [null, ...x.obs] : x.run.outputs);

    const table = el("table", { class: "tape" },
      el("thead", {}, el("tr", {},
        el("th", {}, ""),
        Array.from({ length: n + 1 }, (_, t) => el("th", { class: t === pos ? "current" : "" }, t === 0 ? "start" : String(t))))),
      el("tbody", {},
        tapeRow("input", [null, ...result.input], { cls: "input-row" }),
        [A, B].map((x) => [
          // One machine is Mealy and the other Moore, so the type name is a short, clear label.
          tapeRow(`${typeName(x.m)} state`, x.run.path, { cls: "state-row" }),
          tapeRow(`${typeName(x.m)} out`, outputCells(x), {
            initialCol: x.m.type !== MEALY, mismatchCol, cls: "out-row",
          }),
        ])));

    // The verdict is only final once the whole tape is visible.
    const finished = pos === -1 || pos === n;
    const word = formatWord(result.input);
    let verdict;
    if (!finished) {
      verdict = el("div", { class: "verdict pending" }, `Reading… ${pos} of ${n} symbols`);
    } else if (result.equal) {
      verdict = el("div", { class: "verdict ok" },
        el("strong", {}, "✅ Same behaviour"),
        el("div", {}, `On input ${word}, both machines print `,
          el("code", {}, formatWord(result.observableA)),
          n > 0 ? " (ignoring the Moore machine's shaded initial output)." : " — nothing, apart from the Moore machine's initial output."));
    } else {
      verdict = el("div", { class: "verdict bad" },
        el("strong", {}, "❌ Outputs differ"),
        el("div", {}, `First difference after reading ${result.mismatchAt + 1} symbol(s) (highlighted column).`));
    }

    output.append(
      el("div", { class: "tape-wrap" }, table),
      el("p", { class: "hint" },
        el("span", { class: "legend-initial" }, "a"),
        " shaded = Moore initial output (n+1 symbols vs Mealy's n; it is dropped when comparing)."),
      verdict,
    );
  }

  render();

  return {
    setMachines(original, converted) {
      stop();
      machines = { original, converted };
      run();
    },
    stop() {
      stop();
    },
    /** Put the current position back on the graphs (e.g. when returning to this tab). */
    refresh() {
      if (pos >= 0) show(pos);
    },
    setInput(text) {
      input.value = text;
      stop();
      run();
    },
  };
}
